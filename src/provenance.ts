import type { Scan, Tags } from "./model";

const sourceTag = "XMP-iptcExt:DigitalSourceType";
const historyTag = "XMP-xmpMM:History";
const sourceCode =
  /^https?:\/\/cv\.iptc\.org\/newscodes\/digitalsourcetype\/([a-z0-9_-]{1,96})$/i;
const unsigned =
  "This copy is unsigned. Refer to the source for original credentials.";
const aiNote = "Source includes AI editing information.";
const aiField = /aiinfo|generative/i;
const aiTags = [
  "XMP-iptcExt:AIPromptInformation",
  "XMP-iptcExt:AIPromptWriterName",
  "XMP-iptcExt:AISystemUsed",
  "XMP-iptcExt:AISystemVersionUsed",
];
const aiType =
  /^(?:trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia|compositeSynthetic)$/i;
function isAIType(value: unknown) {
  if (typeof value !== "string") return false;
  const type = value.trim();
  return aiType.test(
    sourceCode.exec(type)?.[1] ?? type.replace(/^digsrctype:/i, ""),
  );
}

export function aiMetadata(tags: Tags) {
  const fields = aiTags.filter((key) => Object.hasOwn(tags, key));
  if (isAIType(tags[sourceTag])) fields.push(sourceTag);
  return fields;
}

export function onlyReframeAINotes(tags: Tags) {
  const events = tags[historyTag];
  return (
    Array.isArray(events) &&
    events.length > 0 &&
    events.every((event) => {
      if (
        event?.SoftwareAgent !== "Reframe" ||
        event.Action !== "edited" ||
        typeof event.Parameters !== "string" ||
        Object.keys(event).some(
          (key) => !["SoftwareAgent", "Action", "Parameters"].includes(key),
        )
      )
        return false;
      const parameters: string = event.Parameters;
      const [start, ...notes] = parameters.split(unsigned + " ");
      if (
        !["Rendered in Reframe. ", "Metadata edited in Reframe. "].includes(
          start,
        ) ||
        notes.length !== 1
      )
        return false;
      return (
        notes[0].endsWith(".") &&
        notes[0]
          .slice(0, -1)
          .split(". ")
          .every(
            (note) =>
              note + "." === aiNote ||
              (note.startsWith("Source type ") &&
                aiType.test(note.slice("Source type ".length))),
          )
      );
    })
  );
}

export function hasSourceDetails(photo: Scan) {
  return Boolean(
    photo.containers ||
    photo.hint ||
    Object.keys(photo.tags).some(
      (key) => /DigitalSourceType|C2PA|JUMBF/i.test(key) || aiField.test(key),
    ),
  );
}

export function sourceHistory(
  tags: Tags,
  operation: "render" | "metadata",
  removeAI = false,
) {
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
  const selected = declared ?? [...codes.keys()].at(-1);
  const type = removeAI && isAIType(selected) ? undefined : selected;
  const notes = [
    rendered ? "Rendered in Reframe." : "Metadata edited in Reframe.",
    unsigned,
  ];
  if (!removeAI && Object.keys(tags).some((key) => aiField.test(key)))
    notes.push(aiNote);
  for (const code of codes.values())
    if (!removeAI || !aiType.test(code))
      notes.push("Source type " + code + ".");
  const parameters = notes.join(" ");
  const replace = !rendered && removeAI && onlyReframeAINotes(tags);
  const args = [
    "-" +
      historyTag +
      (replace ? "=" : "+=") +
      "{action=edited,softwareAgent=Reframe,parameters=" +
      parameters +
      "}",
  ];
  if (!rendered) args.push("-JUMBF:all=");
  if (declared && type && rendered)
    args.push("-TagsFromFile", "/edit", "-" + sourceTag);
  else if (!declared && type) args.push("-" + sourceTag + "=" + type);
  return {
    args,
    hasAI: replace || [...codes.values()].some((code) => aiType.test(code)),
    verify(after: Tags) {
      const history = after[historyTag];
      const event = Array.isArray(history) ? history.at(-1) : undefined;
      if (
        event?.SoftwareAgent !== "Reframe" ||
        event.Parameters !== parameters ||
        (replace && (!Array.isArray(history) || history.length !== 1)) ||
        (type && after[sourceTag] !== type)
      )
        throw Error("The source details could not be verified in this export.");
    },
  };
}
