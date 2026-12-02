module.exports = {
  testEnvironment: 'node',
  testPathIgnorePatterns: ['/node_modules/', '/test/index.test.ts$'],
  transform: { '^.+\\.tsx?$': ['ts-jest', { diagnostics: false }] },
};
