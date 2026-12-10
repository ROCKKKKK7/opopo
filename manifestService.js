const fs = require('node:fs/promises');
const path = require('node:path');
const { UPLOADS_DIR } = require('./mediaService');

const MANIFEST_PATH = path.join(UPLOADS_DIR, 'manifest.json');

let queue = Promise.resolve();

function enqueue(task) {
  const result = queue.then(task);
  queue = result.catch(() => {});
  return result;
}

async function readAll() {
  try {
    return JSON.parse(await fs.readFile(MANIFEST_PATH, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

async function writeAll(records) {
  const tmpPath = `${MANIFEST_PATH}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(records, null, 2));
  await fs.rename(tmpPath, MANIFEST_PATH);
}

function add(record) {
  return enqueue(async () => {
    const records = await readAll();
    await writeAll([record, ...records]);
  });
}

function remove(id, deleteFiles) {
  return enqueue(async () => {
    const records = await readAll();
    const record = records.find((item) => item.id === id);
    if (!record) return false;

    await deleteFiles(record.id);
    await writeAll(records.filter((item) => item !== record));
    return true;
  });
}

module.exports = { readAll, add, remove };
