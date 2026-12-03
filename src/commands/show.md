on a failed build, a developer would want to know:

- which node caused the failure `tartan show -> failed build at 4`
- the logs for that node
- the source of the node

# Show command

`tartan show`

```
Successful Build
================
source at {x}
result at {x}

11 nodes
├── 2 pages (? derived)
├── 10 assets (? derived)
├── 3 handoffs (? derived)
└── 1 container (? derived)

{x} bytes/gb/kb/etc
```
