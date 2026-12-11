// Where the link map's big files live: outside the project, so git never
// picks up gigabytes. Set WIKI_MUSEUM_DATA to use another folder.
import { join } from 'node:path';
import { homedir } from 'node:os';

export const DATA_DIR = process.env.WIKI_MUSEUM_DATA || join(homedir(), 'wiki-museum-data');
export const DUMP_URL = 'https://dumps.wikimedia.org/enwiki/latest/enwiki-latest-pages-articles-multistream.xml.bz2';
export const DUMP_FILE = join(DATA_DIR, 'dump', 'enwiki-latest-pages-articles-multistream.xml.bz2');
// WIKI_MUSEUM_STAGE and WIKI_MUSEUM_MAP build a new map beside the current one
// (for example stage-next and map-next), so a race server keeps working.
export const STAGE_DIR = process.env.WIKI_MUSEUM_STAGE || join(DATA_DIR, 'stage'); // links pulled out of the dump
export const MAP_DIR = process.env.WIKI_MUSEUM_MAP || join(DATA_DIR, 'map'); // the finished link map
export const SEVEN_ZIP = 'C:/Program Files/7-Zip/7z.exe';
export const APP_ID = 'WikiMuseum/0.1 (browser game prototype)';
