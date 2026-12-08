# OpenCode Ecosystem Reference

Use community resources to discover projects, not to establish plugin API
compatibility. Verify a project's supported OpenCode version before copying code.

## Official V2 Development References

| Task | Reference |
|------|-----------|
| Package parts and loading | [Building plugins](https://opencode.ai/docs/build/plugins) |
| Server integration | [Server plugins](https://opencode.ai/docs/build/plugins/server) |
| Terminal extensions | [TUI plugins](https://opencode.ai/docs/build/plugins/cli) |
| Shared methods and events | [Plugin RPC](https://opencode.ai/docs/build/plugins/rpc) |
| Porting an existing plugin | [V1 plugin migration](https://opencode.ai/docs/build/plugins/migrate-v1) |
| Find current documentation pages | [Documentation index](https://opencode.ai/docs/llms.txt) |

During the 2026-12-07 review, the `/docs/ecosystem/` URL returned a page explicitly
labeled V1. Do not treat that listing as a V2 API reference or proof that a listed
plugin runs on V2. Consult the current documentation index rather than assuming
the old ecosystem page or a hard-coded repository edit URL is current.

## Community Discovery

- [awesome-opencode](https://github.com/awesome-opencode/awesome-opencode):
  community-curated projects.
- [opencode.cafe](https://www.opencode.cafe/): community project discovery.

Both URLs responded during this review; their contents and listings have not been
audited for V2 compatibility, maintenance, security, or endorsement.

Before submitting a listing, check the destination's current contribution rules.
Do not assume an old upstream source-tree path remains the submission location.
Publishing or submitting a PR requires a separate request.

## Project References

- [Architecture and migration boundaries](opencode-plugin-architecture.md)
- [Client and SDK choices](sdk-reference.md)
