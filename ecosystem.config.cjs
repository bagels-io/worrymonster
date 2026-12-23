// PM2 process for bagels-prod (deploy.sh starts or restarts it).
// PORT: the port in this site's bagels-io/infra file (sites/<domain>.yml, `app.port`).
module.exports = {
  apps: [
    {
      name: process.env.APP_NAME || "worrymonster",
      // APP_CWD: ~/worrymonster-current on bagels-prod (deploy.sh), so a restart runs the newest release.
      cwd: process.env.APP_CWD || __dirname,
      script: "node_modules/next/dist/bin/next",
      args: `start -p ${process.env.PORT || 3301} -H 127.0.0.1`,
      interpreter: "/usr/bin/node",
      env: { NODE_ENV: "production" },
      max_memory_restart: "600M",
    },
  ],
};
