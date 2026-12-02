const path = require("node:path");
const fs = require("node:fs");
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

const pdfWorker = require.resolve("pdfjs-dist/build/pdf.worker.min.mjs");

module.exports = (_env, argv) => ({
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
      "import.meta.env": JSON.stringify({ ...loadEnv(), MODE: argv.mode ?? "development" }),
    }),
    new CopyWebpackPlugin({
      patterns: [
        { from: path.resolve(__dirname, "public"), to: ".", noErrorOnMissing: true },
        // pdf.js runs its parser in a web worker; ship it next to the app (no CDN).
        { from: pdfWorker, to: "assets/pdf.worker.min.mjs" },
        // Export for SAP fills a copy of the real Python template (decision 64).
        { from: path.resolve(__dirname, "../samples/reference/SP_input_template.xlsx"), to: "templates/" },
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
