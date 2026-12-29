# Constants that mirror a peer's parameter

Before writing a constant that mirrors a peer's parameter (timeout, TTL, limit, page size…), find the peer's real source (a config key or a line of code) and write it into the implementation notes; then answer two questions: can it be derived directly from the peer's data, and what happens on this side when the peer sets the value to an extreme.
