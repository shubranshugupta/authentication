-- AuthCore's database schema, as it stands after every migration (V1 to V17).
--
-- FOR READING ONLY. Nothing runs this file: Flyway builds the schema from db/migration
-- (and only from there), and Hibernate only checks it (ddl-auto: validate). To change the
-- schema, add a new migration (V18__...sql) and update this file to match.
--
-- How the tables relate (every foreign key is "on delete cascade": deleting a user removes
-- everything that belongs to them):
--
--   users ─┬─< user_sessions ─< refresh_tokens
--          ├─< one_time_tokens
--          ├─< known_devices
--          ├─── totp_credentials      (one per user)
--          ├─< recovery_codes
--          └─< social_identities      (at most one Google account per user)
--
--   outbox_messages                    (on its own: emails waiting for RabbitMQ)
--
-- Not in MySQL: rate-limit counters (Redis keys that expire), the audit log (log lines on
-- the logger AUDIT), and the two-factor login challenge and Google sign-in state (a signed
-- token and an encrypted cookie that travel with the requests). Flyway adds one table of
-- its own, flyway_schema_history, which the app doesn't use.


-- The accounts.
create table users (
    id            integer      not null auto_increment,
    first_name    varchar(255) not null,
    last_name     varchar(255),
    email         varchar(255) not null,            -- stored trimmed and lowercased (V2)
    password      varchar(255) not null,            -- "{argon2}..." hash, or an older bcrypt one
    role          enum ('ADMIN', 'USER') not null,
    is_enabled    bit          not null,            -- 1 once the email is verified
    created_at    datetime(6)  not null,
    updated_at    datetime(6)  not null,
    token_version integer      not null default 0,  -- raised to make every access token stop working (V5)
    locked_at     datetime(6),                      -- when an admin locked the account; null if not (V7)
    has_password  bit          not null default 1,  -- 0 for an account made by Google sign-in,
                                                    -- until "forgot password" sets one (V16)
    primary key (id),
    constraint uk_users_email unique (email)
) engine = InnoDB;


-- One per logged-in device (V6). Ends 7 days after its last use or 30 days after the login.
create table user_sessions (
    id           bigint      not null auto_increment,
    user_id      integer     not null,
    device       varchar(255),                      -- the browser's User-Agent
    ip           varchar(45) not null,
    created_at   datetime(6) not null,
    last_used_at datetime(6) not null,
    expires_at   datetime(6) not null,
    primary key (id),
    constraint fk_user_sessions_user foreign key (user_id) references users (id) on delete cascade
) engine = InnoDB;

create index ix_user_sessions_expires_at on user_sessions (expires_at);


-- A session's refresh tokens (V6). Each works once; used ones are kept for a while, so that
-- one coming back again is noticed (someone has a copy) and every session ends.
create table refresh_tokens (
    id         bigint      not null auto_increment,
    session_id bigint      not null,
    token_hash varchar(64) not null,                -- SHA-256 of the token, never the token
    created_at datetime(6) not null,
    used_at    datetime(6),
    primary key (id),
    constraint uk_refresh_tokens_hash unique (token_hash),
    constraint fk_refresh_tokens_session foreign key (session_id) references user_sessions (id) on delete cascade
) engine = InnoDB;

create index ix_refresh_tokens_used_at on refresh_tokens (used_at);


-- Emailed codes and links (V4), one live one per user and purpose. Stored as hashes; each
-- works once, expires, and stops working after 5 wrong guesses.
create table one_time_tokens (
    id          bigint      not null auto_increment,
    user_id     integer     not null,
    purpose     varchar(32) not null,               -- EMAIL_VERIFICATION, PASSWORD_RESET, ACCOUNT_DELETION,
                                                    -- EMAIL_CHANGE, EMAIL_CHANGE_UNDO, SOCIAL_LOGIN
    token_hash  varchar(64) not null,
    attempts    integer     not null,               -- wrong guesses so far
    issued_at   datetime(6) not null,
    expires_at  datetime(6) not null,
    consumed_at datetime(6),
    email       varchar(255),                       -- the address, for an email change and its undo (V11)
    primary key (id),
    constraint uk_one_time_tokens_user_purpose unique (user_id, purpose),
    constraint uk_one_time_tokens_hash unique (token_hash),
    constraint fk_one_time_tokens_user foreign key (user_id) references users (id) on delete cascade
) engine = InnoDB;

create index ix_one_time_tokens_expires_at on one_time_tokens (expires_at);
create index ix_one_time_tokens_email on one_time_tokens (email);


-- Browsers the account has logged in from (V10), so that a new one gets a "new sign-in"
-- email. Forgotten after 90 days unseen.
create table known_devices (
    id           bigint      not null auto_increment,
    user_id      integer     not null,
    device_hash  varchar(64) not null,              -- hash of the deviceId cookie
    created_at   datetime(6) not null,
    last_seen_at datetime(6) not null,
    primary key (id),
    constraint uk_known_devices_user_device unique (user_id, device_hash),
    constraint fk_known_devices_user foreign key (user_id) references users (id) on delete cascade
) engine = InnoDB;

create index ix_known_devices_last_seen_at on known_devices (last_seen_at);


-- A user's authenticator app, for two-factor authentication (V12).
create table totp_credentials (
    user_id         integer       not null,
    secret          varbinary(64) not null,         -- AES-256-GCM encrypted with TOTP_ENCRYPTION_KEY
    created_at      datetime(6)   not null,
    enabled_at      datetime(6),                    -- null until the first code confirms the setup
    last_used_step  bigint        not null,         -- so that each code works once
    failed_attempts integer       not null,         -- 5 wrong in a row: no code is checked for 15 minutes
    last_failed_at  datetime(6),
    primary key (user_id),
    constraint fk_totp_credentials_user foreign key (user_id) references users (id) on delete cascade
) engine = InnoDB;


-- Ten recovery codes per user with two-factor authentication (V12). Each works once.
create table recovery_codes (
    id        bigint      not null auto_increment,
    user_id   integer     not null,
    code_hash varchar(64) not null,                 -- keyed hash, never the code
    used_at   datetime(6),
    primary key (id),
    constraint uk_recovery_codes_user_hash unique (user_id, code_hash),
    constraint fk_recovery_codes_user foreign key (user_id) references users (id) on delete cascade
) engine = InnoDB;


-- Google accounts linked to users (V13), matched by Google's user id, not the email.
create table social_identities (
    id            bigint       not null auto_increment,
    user_id       integer      not null,
    provider      varchar(32)  not null,            -- GOOGLE
    subject       varchar(255) not null,            -- Google's user id
    created_at    datetime(6)  not null,
    last_login_at datetime(6)  not null,
    primary key (id),
    constraint uk_social_identities_provider_subject unique (provider, subject),
    constraint uk_social_identities_user_provider unique (user_id, provider),
    constraint fk_social_identities_user foreign key (user_id) references users (id) on delete cascade
) engine = InnoDB;


-- Emails waiting to be published to RabbitMQ for the notification service (V17, used with
-- NOTIFICATIONS_MODE=queue). Written in the same transaction as the change that caused the
-- email; the relay publishes them and sets published_at once RabbitMQ confirms. Published
-- rows are deleted after 7 days.
create table outbox_messages (
    id           char(36)      not null,            -- the message's id (a UUID), also its RabbitMQ messageId
    type         varchar(32)   not null,            -- 'email'
    payload      varchar(8000) not null,            -- the message as JSON; its "data" (codes, links) encrypted
    created_at   datetime(6)   not null,
    published_at datetime(6),                       -- null until RabbitMQ confirmed it
    attempts     integer       not null default 0,  -- failed publishes so far
    primary key (id)
) engine = InnoDB;

create index ix_outbox_messages_unpublished on outbox_messages (published_at, created_at);
