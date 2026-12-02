// Run from the repo root: node --env-file=backend/.env.local scripts/seed-local-admin.mjs
const url = new URL(process.env.DATABASE_URL || '');
if (url.hostname !== '127.0.0.1' || url.port !== '55433' || process.env.JWT_ISSUER !== 'bonvoy-local-admin') {
    throw new Error('This seed only supports the isolated local admin-test database.');
}
const { prisma } = await import('../backend/dist/lib/prisma.js');
const { hashPassword } = await import('../backend/dist/modules/auth/security/password.js');
try {
    const passwordHash = await hashPassword('BonvoyLocal2026!');
    for (const [email, firstName, lastName, roleName] of [
        ['admin@example.test', 'Jamie', 'Admin', 'administrator'],
        ['traveler@example.test', 'Alex', 'Traveler', null],
        ['friend@example.test', 'Sam', 'Explorer', null],
    ]) {
        await prisma.authUser.upsert({ where: { emailNormalized: email },
            create: { email, emailNormalized: email, passwordHash, roleName, status: 'ACTIVE', emailVerified: true,
                userProfiles: { create: { firstName, lastName } } }, update: {} });
    }
    const author = await prisma.authUser.findUniqueOrThrow({ where: { emailNormalized: 'traveler@example.test' } });
    for (const [slug, title, content] of [
        ['vancouver', 'A quiet weekend in Vancouver', 'A walk by the harbour and a stop for coffee. #city'],
        ['banff', 'Mountain trails in Banff', 'Turquoise lakes, mountain trails and clear night skies. #nature'],
    ]) {
        const destination = await prisma.destination.upsert({ where: { slug }, create: { slug, name: slug === 'banff' ? 'Banff' : 'Vancouver', country: 'Canada' }, update: {} });
        if (!await prisma.post.findFirst({ where: { authorId: author.id, title } }))
            await prisma.post.create({ data: { authorId: author.id, destinationId: destination.id, title, content, tags: ['nature'] } });
    }
    console.log('Local admin and traveler accounts are ready.');
} finally { await prisma.$disconnect(); }
