-- V2: a public id for every user, for PostgreSQL. The same as
-- db/migration/mysql/V2__user_public_id.sql, which explains it.

alter table users add column public_id varchar(36);

-- A random (version 4) UUID for each existing user.
update users set public_id = gen_random_uuid()::text;

alter table users alter column public_id set not null;
alter table users add constraint uk_users_public_id unique (public_id);
