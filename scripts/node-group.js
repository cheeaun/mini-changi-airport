// Run test files in one process so they can share one world build.
const files = process.argv.slice(2)
if (!files.length) throw Error('Choose test files to run')
for (const file of files) await import('../' + file)
