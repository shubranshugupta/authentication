-- V16: whether the user has a password they chose. An account made by signing in with
-- Google gets a random one nobody knows, until "forgot password" sets a real one; the web
-- app uses this to say so before asking for a password it doesn't have.
-- Accounts from before count as having one: nothing tells the two apart afterwards.
alter table users add column has_password bit not null default 1;
