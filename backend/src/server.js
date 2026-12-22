const app = require('./app');
const env = require('./config/env');
const { firebaseMode } = require('./config/firebaseAdmin');
const { seedDatabase } = require('./seed/seedData');

async function startServer() {
  try {
    if (env.ALLOW_AUTO_SEED) {
      const seedState = await seedDatabase({ forceReset: false });
      if (seedState.seeded) {
        console.log(
          `[CENTRAL RESERVE] Initialized database (${seedState.institutionsCount} institutions, ${seedState.reserveAccountsCount} reserve accounts, ${seedState.transactionsCount} double-entry transactions).`
        );
      }
    }

    app.listen(env.PORT, () => {
      console.log('========================================================================');
      console.log('  CENTRAL RESERVE — Online & Central Banking Platform');
      console.log(`  API Endpoint : http://localhost:${env.PORT}/api/v1`);
      console.log(`  Database Mode: ${firebaseMode}`);
      console.log('========================================================================');
    });
  } catch (err) {
    console.error('[CENTRAL RESERVE] Failed to start backend server:', err);
    process.exit(1);
  }
}

startServer();
