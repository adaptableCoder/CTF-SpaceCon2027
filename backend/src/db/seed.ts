import 'dotenv/config';
import { prisma } from './prisma';

async function main() {
  await prisma.eventState.upsert({
    where: { id: 'singleton' },
    update: {},
    create: {
      id: 'singleton',
      currentPhase: 'LOBBY',
    },
  });

  console.log('Initialized EventState singleton.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
