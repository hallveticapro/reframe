import { statSync } from "node:fs";
import { defineConfig } from "vite";
import { documentHtml, guides } from "./site/document.tsx";

export default defineConfig({
  build: { rolldownOptions: { input: ["index.html", "404.html", ...guides] } },
  plugins: [
    {
      name: "reframe-pages",
      transformIndexHtml: {
        order: "pre",
        handler: (html, ctx) => documentHtml(html, ctx.path),
      },
    },
  ],
  define: {
    "import.meta.env.METADATA_ENGINE_BYTES": statSync(
      new URL(import.meta.resolve("@6over3/zeroperl-ts/zeroperl.wasm")),
    ).size,
  },
  worker: {
    format: "es",
    plugins: () => [
      {
        name: "zeroperl-worker-fetch",
        transform(code, id) {
          if (!id.endsWith("/zeroperl-ts/dist/esm/index.js")) return;
          const stdout = "withStdIo:{stdout:";
          const check = 'typeof window<"u"&&typeof document<"u"';
          if (!code.includes(check) || !code.includes(stdout))
            throw Error("Review ZeroPerl worker support before upgrading");
          return code
            .replace(check, 'typeof self!=="undefined"')
            .replace(stdout, "withStdIo:{outputBuffers:true,stdout:");
        },
      },
    ],
  },
});
