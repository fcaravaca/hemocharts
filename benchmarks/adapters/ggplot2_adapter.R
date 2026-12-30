#!/usr/bin/env Rscript
# ggplot2 adapter for the static export benchmark.

suppressPackageStartupMessages(library(ggplot2))

args <- commandArgs(trailingOnly = TRUE)
samples <- if (length(args) >= 1L) as.integer(args[1L]) else 5L

cat(sprintf("META ggplot2 %s\n", as.character(packageVersion("ggplot2"))))

workloads <- list(
  list("scatter_1k", "scatter", 1000L),
  list("scatter_10k", "scatter", 10000L),
  list("scatter_20k", "scatter", 20000L),
  list("line_1k", "line", 1000L),
  list("line_10k", "line", 10000L),
  list("bars_100", "bars", 100L),
  list("bars_1k", "bars", 1000L)
)

data_for <- function(kind, n) {
  i <- 0:(n - 1)
  if (kind == "scatter") {
    data.frame(
      x = 5000 + (i * 142857) %% 100003,
      y = 5000 + ((i * i * 71) %% 100043)
    )
  } else if (kind == "line") {
    data.frame(
      x = i,
      y = 10 + ((i * 7919) %% 1000) * 0.08
    )
  } else {
    data.frame(
      x = i,
      y = 5 + ((i * 2654435761) %% 1000) * 0.09
    )
  }
}

render <- function(kind, df, fmt) {
  out <- tempfile(fileext = paste0(".", fmt))
  on.exit(unlink(out), add = TRUE)
  t0 <- as.numeric(Sys.time())
  p <- ggplot(df, aes(x = x, y = y)) + theme_classic()
  if (kind == "scatter") {
    p <- p + geom_point(size = 1.8, stroke = 0, colour = "#b3001b")
  } else if (kind == "line") {
    p <- p + geom_line(linewidth = 0.4, colour = "#b3001b")
  } else {
    p <- p + geom_col(width = 0.8, colour = NA, fill = "#b3001b")
  }
  if (fmt == "svg") {
    if (requireNamespace("svglite", quietly = TRUE)) {
      svglite::svglite(out, width = 12, height = 8)
    } else {
      grDevices::svg(out, width = 12, height = 8)
    }
  } else if (fmt == "pdf") {
    grDevices::pdf(out, width = 12, height = 8, onefile = TRUE)
  } else {
    grDevices::png(out, width = 1200, height = 800, res = 100, type = "cairo")
  }
  print(p)
  dev.off()
  t1 <- as.numeric(Sys.time())
  nbytes <- file.info(out)$size
  if (is.na(nbytes) || nbytes <= 0) stop(paste("empty output for", fmt))
  head <- readBin(out, what = "raw", n = min(nbytes, 1024L))
  if (fmt == "svg") {
    lines <- readLines(out, n = 50L, warn = FALSE)
    if (!any(grepl("<svg", lines, fixed = TRUE))) stop("invalid SVG output")
  } else if (fmt == "pdf") {
    if (!identical(head[1:4], charToRaw("%PDF"))) stop("invalid PDF output")
  } else {
    sig <- as.raw(c(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))
    if (!identical(head[1:8], sig)) stop("invalid PNG output")
  }
  list(ns = round((t1 - t0) * 1e9), bytes = as.integer(nbytes))
}

formats <- c("svg", "pdf", "png")
for (w in workloads) {
  label <- w[[1L]]
  kind <- w[[2L]]
  df <- data_for(kind, w[[3L]])
  for (fmt in formats) {
    render(kind, df, fmt)  # warm-up
    for (k in seq_len(samples)) {
      res <- render(kind, df, fmt)
      cat(sprintf("ROW %s %s %.0f %.0f\n", label, fmt, res$ns, res$bytes))
      flush(stdout())
    }
  }
}
