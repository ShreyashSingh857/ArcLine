const { defineConfig } = require('prisma/config');
module.exports = defineConfig({ schema: '/tmp/schema.prisma', datasource: { url: 'postgresql://unused:unused@localhost:5432/unused' } });
