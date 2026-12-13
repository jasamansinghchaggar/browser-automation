import { createRequire } from "node:module"
import { esbuildPlugin } from "@trigger.dev/build/extensions"
import { defineConfig } from "@trigger.dev/sdk"

const require = createRequire(import.meta.url)

export default defineConfig({
  project: "proj_fgqpfkmsfmjvjuekxfln",
  runtime: "node",
  logLevel: "log",
  // The max compute seconds a task is allowed to run. If the task run exceeds this duration, it will be stopped.
  // You can override this on an individual task.
  // See https://trigger.dev/docs/runs/max-duration
  maxDuration: 3600,
  retries: {
    enabledInDev: true,
    default: {
      maxAttempts: 3,
      minTimeoutInMs: 1000,
      maxTimeoutInMs: 10000,
      factor: 2,
      randomize: true,
    },
  },
  dirs: ["features/workflows/tasks"],
  build: {
    extensions: [
      esbuildPlugin(
        {
          name: "userland-punycode",
          setup(build) {
            // Older URL parsers import Node's deprecated built-in.
            build.onResolve({ filter: /^(node:)?punycode$/ }, () => ({
              path: require.resolve("punycode/"),
            }))
          },
        },
        { placement: "first" }
      ),
    ],
  },
})
