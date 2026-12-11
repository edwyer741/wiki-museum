// Splits a section's blocks into aisles: a new aisle at each subheading, and
// every data table in an aisle of its own, so table rows never share a room
// with paragraphs. A table's aisle is named after its caption, else
// "<subsection>: table"; paragraphs after it go on in "<subsection> (cont.)".
//
//   groupBlocks(section) -> [ { name, blocks }, ... ]   (never an empty one)

export function groupBlocks(section) {
  const groups = [];
  let name = section.title;
  let group = { name, blocks: [] };
  const close = () => {
    if (group.blocks.length) groups.push(group);
  };
  for (const block of section.blocks) {
    if (block.type === 'heading') {
      close();
      name = block.text;
      group = { name, blocks: [] };
    } else if (block.table) {
      close();
      groups.push({ name: block.caption || `${name}: table`, blocks: [block] });
      group = { name: `${name} (cont.)`, blocks: [] };
    } else {
      group.blocks.push(block);
    }
  }
  close();
  return groups;
}
