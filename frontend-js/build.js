const fs = require('node:fs/promises');
const path = require('node:path');

const projectDir = __dirname;
const standaloneDir = path.join(projectDir, '.next', 'standalone');
const outputDir = path.join(projectDir, 'standalone-build');

async function copyIfPresent(source, destination) {
  try {
    await fs.cp(source, destination, { recursive: true, force: true });
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function main() {
  await fs.mkdir(path.join(standaloneDir, '.next', 'static'), { recursive: true });
  await copyIfPresent(path.join(projectDir, '.next', 'static'), path.join(standaloneDir, '.next', 'static'));
  await copyIfPresent(path.join(projectDir, 'public'), path.join(standaloneDir, 'public'));
  await fs.cp(standaloneDir, outputDir, { recursive: true, force: true });
  console.log(`Standalone deployment files copied to ${outputDir}`);
}

main().catch((error) => {
  console.error('Failed to create standalone-build:', error);
  process.exitCode = 1;
});
