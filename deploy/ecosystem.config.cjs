// PM2 process file:  pm2 start deploy/ecosystem.config.cjs && pm2 save && pm2 startup
module.exports = {
  apps: [
    {
      name: "bureau",
      script: "dist/server.js",
      cwd: __dirname + "/..",
      instances: 1, // one process: the agent runner and SQLite live in it
      exec_mode: "fork",
      env: { NODE_ENV: "production" },
      max_memory_restart: "800M",
    },
  ],
};
