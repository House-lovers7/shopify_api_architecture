import winston from "winston";

const { combine, timestamp, printf, colorize } = winston.format;

const logFormat = printf(({ level, message, timestamp, module }) => {
  return `${timestamp} [${module}] ${level}: ${message}`;
});

export function createLogger(module: string): winston.Logger {
  return winston.createLogger({
    level: process.env.LOG_LEVEL || "info",
    format: combine(
      timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
      winston.format((info) => {
        info.module = module;
        return info;
      })(),
      colorize(),
      logFormat
    ),
    transports: [
      new winston.transports.Console(),
      new winston.transports.File({
        filename: "logs/error.log",
        level: "error",
      }),
      new winston.transports.File({
        filename: "logs/combined.log",
      }),
    ],
  });
}
