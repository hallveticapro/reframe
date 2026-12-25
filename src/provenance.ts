import type { Scan, Tags } from "./model";

const sourceTag = "XMP-iptcExt:DigitalSourceType";
const historyTag = "XMP-xmpMM:History";
const sourceCode =
  /^https?:\/\/cv\.iptc\.org\/newscodes\/digitalsourcetype\/([a-z0-9_-]{1,96})$/i;
const aiField = /aiinfo|generative/i;
export function hasSourceDetails(photo: Scan) {
  return Boolean(
    photo.containers ||
    photo.hint ||
    Object.keys(photo.tags).some(
      (key) => /DigitalSourceType|C2PA|JUMBF/i.test(key) || aiField.test(key),
    ),
  );
}

export function sourceHistory(tags: Tags, operation: "render" | "metadata") {
  const rendered = operation === "render";
  const actions = tags["CBOR:Actions"];
  const codes = new Map<string, string>();
  if (Array.isArray(actions)) {
    for (const action of actions) {
      const value = action?.digitalSourceType ?? action?.DigitalSourceType;
      const code = typeof value === "string" && sourceCode.exec(value);
      if (code) codes.set(value, code[1]);
    }
  }
  const direct = tags[sourceTag];
  const declared =
    typeof direct === "string" && direct.length > 0 ? direct : undefined;
  const type = declared ?? [...codes.keys()].at(-1);
  const notes = [
    rendered ? "Rendered in Reframe." : "Metadata edited in Reframe.",
    "This copy is unsigned. Refer to the source for original credentials.",
  ];
  if (Object.keys(tags).some((key) => aiField.test(key)))
    notes.push("Source includes AI editing information.");
  for (const code of codes.values()) notes.push("Source type " + code + ".");
  const parameters = notes.join(" ");
  const args = [
    "-XMP-xmpMM:History+={action=edited,softwareAgent=Reframe,parameters=" +
      parameters +
      "}",
  ];
  if (!rendered) args.push("-JUMBF:all=");
  if (declared && rendered)
    args.push("-TagsFromFile", "/edit", "-" + sourceTag);
  else if (!declared && type) args.push("-" + sourceTag + "=" + type);
  return {
    args,
    verify(after: Tags) {
      const history = after[historyTag];
      const event = Array.isArray(history) ? history.at(-1) : undefined;
      if (
        event?.SoftwareAgent !== "Reframe" ||
        event.Parameters !== parameters ||
        (type && after[sourceTag] !== type)
      )
        throw Error("The source details could not be verified in this export.");
    },
  };
}
