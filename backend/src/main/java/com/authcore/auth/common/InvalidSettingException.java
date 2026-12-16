package com.authcore.auth.common;

import lombok.Getter;

/** A setting has a value the app doesn't know, such as DB_TYPE=oracle. */
@Getter
public class InvalidSettingException extends RuntimeException {
    private final String name;
    private final String value;
    private final String expected;

    public InvalidSettingException(String name, String value, String expected) {
        super(name + " is \"" + value + "\": expected " + expected);
        this.name = name;
        this.value = value;
        this.expected = expected;
    }
}
