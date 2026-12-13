
package com.trustgraph.trustgraph;

public record RegisterRequest(
    String name,
    String email,
    String password
) {
}
