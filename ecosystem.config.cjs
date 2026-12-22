// PM2 process for bagels-prod (deploy.sh starts or reloads it).
// PORT: the port in this site's bagels-io/infra file (sites/<domain>.yml, `app.port`).
module.exports = {
  apps: [
    {
      name: "worrymonster",
      cwd: __dirname,
      script: "server.js",
      env: { NODE_ENV: "production", PORT: process.env.PORT || "3301" },
      max_memory_restart: "600M",
    },
  ],
};
