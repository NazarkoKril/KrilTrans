import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Відкриті сторінки браузер пам'ятає хвилину: повернення назад — миттєво.
    // Після будь-якої зміни (revalidatePath у діях) пам'ять очищується.
    staleTimes: { dynamic: 60, static: 300 },
    // Наведення/дотик до посилання — сторінка вже вантажиться, поки палець іде вниз.
    dynamicOnHover: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
