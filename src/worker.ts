import { inspect } from "./parse";
onmessage = async (e) => {
  try {
    postMessage(inspect(new Uint8Array(await e.data.arrayBuffer())));
  } catch (err) {
    postMessage({ error: String(err) });
  }
};
