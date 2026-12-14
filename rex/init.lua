local leader = "ctrl+a"
-- Repeat-mode preamble for tmux `bind -r` (Rex has no repeat timer): the leader then
-- ctrl+r enters the mode, enter or escape leaves it. Written once, before repeat-mode.
rex.mode("repeat", { exclusive = true })
rex.bind(leader .. ">ctrl+r", "client.mode.enter", { name = "repeat" })
rex.bind("repeat/enter", "client.mode.exit")
rex.bind("repeat/escape", "client.mode.exit")

-- Splits
rex.bind(leader .. ">s", "pane.split", { direction = "down" })
rex.bind(leader .. ">v", "pane.split", { direction = "right" })
rex.bind(leader .. ">ctrl+s", "pane.split", { direction = "down" })
rex.bind(leader .. ">ctrl+v", "pane.split", { direction = "right" })

-- Pane Focus
rex.bind(leader .. ">h", "pane.focus", { direction = "left" })
rex.bind(leader .. ">j", "pane.focus", { direction = "down" })
rex.bind(leader .. ">k", "pane.focus", { direction = "up" })
rex.bind(leader .. ">l", "pane.focus", { direction = "right" })
rex.bind(leader .. ">ctrl+h", "pane.focus", { direction = "left" })
rex.bind(leader .. ">ctrl+j", "pane.focus", { direction = "down" })
rex.bind(leader .. ">ctrl+k", "pane.focus", { direction = "up" })
rex.bind(leader .. ">ctrl+l", "pane.focus", { direction = "right" })

-- Pane Resize
rex.bind(leader .. ">shift+,", "pane.resize", { amount = 10, direction = "left" })
rex.bind("repeat/shift+,", "pane.resize", { amount = 10, direction = "left" })
rex.bind(leader .. ">shift+.", "pane.resize", { amount = 10, direction = "right" })
rex.bind("repeat/shift+.", "pane.resize", { amount = 10, direction = "right" })
rex.bind(leader .. ">-", "pane.resize", { amount = 10, direction = "down" })
rex.bind("repeat/-", "pane.resize", { amount = 10, direction = "down" })
rex.bind(leader .. ">shift+=", "pane.resize", { amount = 10, direction = "up" })
rex.bind("repeat/shift+=", "pane.resize", { amount = 10, direction = "up" })

-- Sessions
rex.bind(leader .. ">shift+c", "session.new")
rex.bind(leader .. ">shift+l", "session.switch")

-- Send prefix key to the program
rex.bind(leader .. ">a", "pane.send_key", { key = leader })

-- Config
rex.bind(leader .. ">r", "client.config.reload")

-- Tabs
rex.bind(leader .. ">shift+n", "client.tab.new")
rex.bind(leader .. ">c", "client.tab.new")
