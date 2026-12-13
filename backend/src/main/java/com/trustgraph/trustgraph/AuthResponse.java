
package com.trustgraph.trustgraph;

public record AuthResponse(
    String token,
    Long userId,
    String name,
    String email
) {
}
