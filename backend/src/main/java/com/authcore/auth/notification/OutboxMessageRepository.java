package com.authcore.auth.notification;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface OutboxMessageRepository extends JpaRepository<OutboxMessage, String> {
    /**
     * The oldest unpublished messages, locked until the transaction ends. Rows another
     * server's relay has locked are skipped, not waited for: two relays never publish the
     * same row at the same time.
     */
    @Query(value = """
            select * from outbox_messages
            where published_at is null
            order by created_at
            limit :limit
            for update skip locked""", nativeQuery = true)
    List<OutboxMessage> lockUnpublished(@Param("limit") int limit);

    long countByPublishedAtIsNull();

    @Query("select min(m.createdAt) from OutboxMessage m where m.publishedAt is null")
    Optional<Instant> oldestUnpublished();

    long countByPublishedAtIsNullAndCreatedAtBefore(Instant before);

    @Modifying
    @Query("delete from OutboxMessage m where m.publishedAt < :before")
    int deletePublishedBefore(@Param("before") Instant before);
}
