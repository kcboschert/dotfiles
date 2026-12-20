return {
  {
    "mason-org/mason.nvim",
    opts = {
      ensure_installed = {
        "tree-sitter-cli",
        -- needed while omnisharp release artifiacts have a new name
        -- https://github.com/mason-org/mason-registry/issues/18101
        -- https://github.com/mason-org/mason-registry/issues/18430
        "omnisharp@v1.39.15",
      },
    },
  },
}
