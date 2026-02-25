# Stress testing plan

Target: >= 100 concurrent uploads and degraded networks.

- Use k6 to create 100 virtual users.
- Each VU uploads 1–3 files (5–50MB) using init/chunk/finalize.
- Simulate packet loss/latency with `tc netem` (Linux) or a network conditioner tool.
- Capture success rate, chunk latency, and server error rate from logs.
