'use strict';

/**
 * The app supports Node 24 only (see .nvmrc and package.json "engines").
 * Fail fast with a clear message instead of breaking later in a confusing way.
 */
const REQUIRED_MAJOR = 24;

function assertSupportedNode(version = process.versions.node) {
  const major = Number(String(version).split('.')[0]);
  if (major !== REQUIRED_MAJOR) {
    throw new Error(
      `This app requires Node ${REQUIRED_MAJOR}.x (found ${version}). Run \`nvm use\` in the project folder.`
    );
  }
}

module.exports = { assertSupportedNode, REQUIRED_MAJOR };
