const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const webpack = require("webpack");
const dotenv = require("dotenv");
const HtmlWebpackPlugin = require("html-webpack-plugin");
const CopyWebpackPlugin = require("copy-webpack-plugin");

// Load .env then .env.local (later files win); only APP_* keys reach the app.
function loadEnv() {
  const env = {};
  for (const file of [".env", ".env.local"]) {
    const full = path.resolve(__dirname, file);
    if (fs.existsSync(full)) Object.assign(env, dotenv.parse(fs.readFileSync(full)));
  }
  for (const [key, value] of Object.entries(process.env)) if (key.startsWith("APP_")) env[key] = value;
  return Object.fromEntries(Object.entries(env).filter(([key]) => key.startsWith("APP_")));
}

/** Version, commit and day of this build: shown in Help and written into every file for SAP. */
function buildInfo() {
  const git = (args) => {
    try {
      return execFileSync("git", args, { cwd: __dirname, stdio: ["ignore", "pipe", "ignore"] })
        .toString()
        .trim();
    } catch {
      return "";
    }
  };
  const changed = git(["status", "--porcelain", "--", "src", "public", "package.json"]) ? "+" : "";
  const commit = git(["rev-parse", "--short=7", "HEAD"]);
  return {
    VERSION: require("./package.json").version,
    COMMIT: commit ? commit + changed : "no git",
    BUILT: new Date().toISOString().slice(0, 10),
  };
}

const pdfWorker = require.resolve("pdfjs-dist/build/pdf.worker.min.mjs");

module.exports = (_env, argv) => {
  const env = loadEnv();
  const info = buildInfo();
  return config(argv, env, info);
};

const config = (argv, env, info) => ({
  entry: path.resolve(__dirname, "src/main.tsx"),
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "assets/[name].[contenthash].js",
    clean: true,
    publicPath: "auto",
  },
  resolve: {
    extensions: [".tsx", ".ts", ".jsx", ".js", ".mjs"],
    extensionAlias: { ".js": [".ts", ".tsx", ".js"] },
  },
  module: {
    rules: [
      // .ts files must not get the JSX parser, or generics like <T>(v: T) => v fail to parse.
      ...[
        { test: /\.(ts|js|mjs)$/, react: false },
        { test: /\.(tsx|jsx)$/, react: true },
      ].map(({ test, react }) => ({
        test,
        exclude: /node_modules/,
        use: {
          loader: "babel-loader",
          options: {
            presets: [
              ["@babel/preset-env", { targets: "defaults, not IE 11" }],
              ...(react
                ? [["@babel/preset-react", { runtime: "automatic", development: argv.mode !== "production" }]]
                : []),
              "@babel/preset-typescript",
            ],
          },
        },
      })),
      { test: /\.css$/i, use: ["style-loader", "css-loader"] },
    ],
  },
  plugins: [
    new webpack.DefinePlugin({
      "import.meta.env": JSON.stringify({ ...env, ...info, MODE: argv.mode ?? "development" }),
    }),
    // read by `npm run publish`: a build with the data in the browser is never published
    {
      apply: (compiler) =>
        compiler.hooks.thisCompilation.tap("BuildInfo", (c) =>
          c.hooks.processAssets.tap("BuildInfo", () =>
            c.emitAsset(
              "build-info.json",
              new webpack.sources.RawSource(
                JSON.stringify(
                  {
                    ...info,
                    BACKEND: env.APP_DATA_BACKEND ?? "local",
                    TRAINING: env.APP_TRAINING === "true",
                  },
                  null,
                  2,
                ),
              ),
            ),
          ),
        ),
    },
    new CopyWebpackPlugin({
      patterns: [
        { from: path.resolve(__dirname, "public"), to: ".", noErrorOnMissing: true },
        // pdf.js runs its parser in a web worker; ship it next to the app (no CDN).
        { from: pdfWorker, to: "assets/pdf.worker.min.mjs" },
        // sample parts and quotes: only the training app has them (decision 94)
        ...(env.APP_TRAINING === "true"
          ? [{ from: path.resolve(__dirname, "training"), to: "training" }]
          : []),
      ],
    }),
    new HtmlWebpackPlugin({ template: path.resolve(__dirname, "index.html") }),
  ],
  devtool: "source-map",
  devServer: {
    host: "127.0.0.1",
    port: Number(process.env.PORT ?? 5175),
    open: false,
    hot: true,
    historyApiFallback: true,
    static: { directory: path.resolve(__dirname, "public") },
  },
  performance: { hints: false },
});
