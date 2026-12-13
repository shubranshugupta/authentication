package com.authcore.notification.dedupe;

import java.util.UUID;

import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import com.authcore.notification.common.NotificationProperties;

/**
 * The ids of the messages already sent, kept in Redis for a while
 * ({@code notification.sent-ids-kept}, 7 days): a message can arrive twice (the auth
 * service published it again after a lost confirm, or this service stopped before
 * acknowledging it), and the second one is skipped.
 *
 * <p>Use a Redis database of its own (REDIS_DATABASE, 1 by default), so these keys never mix
 * with the auth service's rate limits.
 */
@Component
public class SentMessages {
    private static final String PREFIX = "notification:sent:";

    private final StringRedisTemplate redis;
    private final NotificationProperties properties;

    public SentMessages(StringRedisTemplate redis, NotificationProperties properties) {
        this.redis = redis;
        this.properties = properties;
    }

    public boolean wasSent(UUID id) {
        return Boolean.TRUE.equals(redis.hasKey(PREFIX + id));
    }

    public void sent(UUID id) {
        redis.opsForValue().set(PREFIX + id, "1", properties.sentIdsKept());
    }
}
