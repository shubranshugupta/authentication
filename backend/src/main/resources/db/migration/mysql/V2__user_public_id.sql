-- V2: a public id for every user, for MySQL. The PostgreSQL version is
-- db/migration/postgresql/V2__user_public_id.sql.
--
-- A random UUID that other apps see: the "sub" of access tokens, and the {id} of the admin
-- API. The integer id stays inside AuthCore (foreign keys, audit log): it gives away how many
-- users there are, and in which order they came. Text, like outbox_messages.id, so both
-- databases store it the same way.

alter table users add column public_id varchar(36);

-- A random (version 4) UUID for each existing user. MySQL's uuid() is version 1, made from
-- the time and the server's network card: not what an id meant to give nothing away should be.
update users set public_id = lower(concat_ws('-',
        hex(random_bytes(4)),
        hex(random_bytes(2)),
        concat('4', substr(hex(random_bytes(2)), 2)),
        concat(substr('89ab', 1 + floor(rand() * 4), 1), substr(hex(random_bytes(2)), 2)),
        hex(random_bytes(6))));

alter table users modify column public_id varchar(36) not null;
alter table users add constraint uk_users_public_id unique (public_id);
