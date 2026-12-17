package com.authcore.auth.user;

import java.time.Instant;
import java.util.UUID;

import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.type.SqlTypes;
import org.jspecify.annotations.Nullable;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.validation.constraints.Email;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;

@Getter
@Setter
@ToString
@Entity
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Table(name = "users")
public class User {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id", updatable = false, nullable = false)
    private Integer id;

    /**
     * The id other apps see: the "sub" of access tokens, and the {id} of the admin API. A
     * random UUID, set when the user is saved the first time. The integer id above stays
     * inside AuthCore: it would tell how many users there are.
     */
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "public_id", length = 36, unique = true, updatable = false, nullable = false)
    private UUID publicId;

    @Column(name = "first_name", nullable = false)
    private String firstName;

    @Column(name = "last_name")
    private String lastName;

    @Column(name = "email", unique = true, nullable = false)
    @Email(message = "Email should be valid")
    private String email;

    @ToString.Exclude
    @Column(name = "password", nullable = false)
    private String password;

    /**
     * False while the password is a random one nobody knows: an account made by signing in
     * with Google. Use {@link #choosePassword} and {@link #setUnknownPassword} to change it.
     */
    @Builder.Default
    @Getter(lombok.AccessLevel.NONE)
    @Setter(lombok.AccessLevel.NONE)
    @Column(name = "has_password", nullable = false)
    private boolean hasPassword = true;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false, nullable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "role", nullable = false)
    private Role role;

    @Column(name = "is_enabled", nullable = false)
    private boolean enabled;

    /** Part of every access token (H6). */
    @Column(name = "token_version", nullable = false)
    private int tokenVersion;

    /** When an admin locked the account; null if it isn't locked. */
    @Column(name = "locked_at")
    private @Nullable Instant lockedAt;

    @PrePersist
    void givePublicId() {
        if (publicId == null)
            publicId = UUID.randomUUID();
    }

    public boolean isLocked() {
        return lockedAt != null;
    }

    public boolean hasPassword() {
        return hasPassword;
    }

    /** A password the user chose: at a reset, a change, or when undoing an email change. */
    public void choosePassword(String hash) {
        this.password = hash;
        this.hasPassword = true;
    }

    /** A random password nobody knows (signing in with Google): "forgot password" sets one. */
    public void setUnknownPassword(String hash) {
        this.password = hash;
        this.hasPassword = false;
    }

    /** Makes every access token issued so far stop working. */
    public void invalidateAccessTokens() {
        tokenVersion++;
    }

    // JPA entities compare by database id only (Lombok's @Data compares every field and
    // prints the password hash). getId() (not the field) works on Hibernate
    // proxies; the constant hashCode stays stable when a new entity gets its id.
    @Override
    public boolean equals(Object other) {
        if (this == other)
            return true;
        if (!(other instanceof User that))
            return false;
        return getId() != null && getId().equals(that.getId());
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}
