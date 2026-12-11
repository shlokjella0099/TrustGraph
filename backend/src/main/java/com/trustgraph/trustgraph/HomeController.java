package com.trustgraph.trustgraph;

import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HomeController {
    @GetMapping("/")
    public Map<String, String> home() {
        return Map.of("application", "TrustGraph", "status", "running", "message", "Document integrity API is ready.");
    }
}
