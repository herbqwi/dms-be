const res = await fetch('http://localhost:3000/api/v1/health');
process.exit(res.ok ? 0 : 1);
