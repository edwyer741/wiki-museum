// Splits a section's blocks into aisles: a new aisle at each subheading, and
// every data table in an aisle of its own, so table rows never share a room
// with paragraphs. A table's aisle is named after its caption, else
// "<subsection>: table" ("…: table 2" for the next one). Paragraphs after a
// table go on in "<subsection> (cont.)", or just "<subsection>" if no
// paragraphs came before it.
//
//   groupBlocks(section) -> [ { name, blocks }, ... ]   (never an empty one)

export function groupBlocks(section) {
  const groups = [];
  let name = section.title;
  let tables = 0; // tables without captions so far in this subsection
  let hadText = false; // paragraphs so far in this subsection
  let group = { name, blocks: [] };
  const close = () => {
    if (group.blocks.length) groups.push(group);
  };
  for (const block of section.blocks) {
    if (block.type === 'heading') {
      close();
      name = block.text;
      tables = 0;
      hadText = false;
      group = { name, blocks: [] };
    } else if (block.table) {
      close();
      const label = block.caption || `${name}: table${++tables > 1 ? ` ${tables}` : ''}`;
      groups.push({ name: label, blocks: [block] });
      group = { name: hadText ? `${name} (cont.)` : name, blocks: [] };
    } else {
      group.blocks.push(block);
      hadText = true;
    }
  }
  close();
  return groups;
}
