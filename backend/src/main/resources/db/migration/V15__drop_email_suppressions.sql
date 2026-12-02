-- V15: the suppression list from V14 is gone again. It was filled by SES's bounce and
-- complaint reports (through SNS), and email now goes over SMTP only (Gmail, Mailpit or
-- SES's SMTP endpoint), which reports nothing back. V14 stays, since databases that
-- already ran it need it to validate.

drop table if exists email_suppressions;
