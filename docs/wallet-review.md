# Wallet review request

Please review the exact origin https://cianmanrun.github.io and path /CellWork/ for the reported connection or signing block. The repository is https://github.com/cianmanrun/CellWork. A block on a shared hosting origin may have causes outside our application. We do not ask users to dismiss warnings.

Connections use Solana Wallet Standard. A participant explicitly selects a square and reviews the cut before signing. The transaction contains one CellWork erase instruction. The first signer is the project fee payer. The second signer is the read-only participant. Only the generation state is writable besides the fee payer. There are no token approvals or participant transfers. See public/wire.js and sponsorship.js.

A finalized example with the participant starting and ending at zero SOL is [this receipt](https://explorer.solana.com/tx/5jUoHaa9Pzf2h5fpHKps7Q64e1rGu49GcDFoYrYkseiCUpJ1DdvumqRb8N3B17CuSPJLdTbLFEGBA2t3wPBL2t8q). Could you confirm whether the warning comes from the origin, the deployed program, or support for partially signed transactions with a separate payer?

When filing, attach the affected wallet version and a redacted screenshot. Never include recovery words, keys, or session tokens.
