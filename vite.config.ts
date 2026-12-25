import { defineConfig } from "vite";

export default defineConfig({
  worker: {
    format: "es",
    plugins: () => [
      {
        name: "zeroperl-worker-fetch",
        transform(code, id) {
          if (!id.endsWith("/zeroperl-ts/dist/esm/index.js")) return;
          const check = 'typeof window<"u"&&typeof document<"u"';
          if (!code.includes(check))
            throw Error("Review ZeroPerl worker support before upgrading");
          return code.replace(check, 'typeof self!=="undefined"');
        },
      },
    ],
  },
});
