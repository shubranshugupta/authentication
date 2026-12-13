-- V17: the transactional outbox for emails (NOTIFICATIONS_MODE=queue). An email the app
-- asks for is written here in the same transaction as the change that caused it, and the
-- OutboxRelay publishes it to RabbitMQ afterwards, for the notification service. So an
-- email goes out if and only if its transaction committed, even if the app stops in
-- between. The template's values in the payload are encrypted (PayloadCipher): codes and
-- links never sit here in plain text.
create table outbox_messages (
    id           char(36)      not null,           -- the message's id (a UUID), also its RabbitMQ messageId
    type         varchar(32)   not null,           -- 'email'
    payload      varchar(8000) not null,           -- the message as JSON, its "data" encrypted
    created_at   datetime(6)   not null,
    published_at datetime(6),                      -- null until RabbitMQ confirmed it
    attempts     integer       not null default 0, -- failed publishes so far
    primary key (id)
) engine = InnoDB;

-- The relay's question: the oldest unpublished rows.
create index ix_outbox_messages_unpublished on outbox_messages (published_at, created_at);
