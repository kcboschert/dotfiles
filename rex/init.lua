local leader = "ctrl+a"
-- Repeat-mode preamble for tmux `bind -r` (Rex has no repeat timer): the leader then
-- ctrl+r enters the mode, enter or escape leaves it. Written once, before repeat-mode.
rex.mode("repeat", { exclusive = true })
rex.bind(leader .. ">ctrl+r", "client.mode.enter", { name = "repeat" })
rex.bind("repeat/enter", "client.mode.exit")
rex.bind("repeat/escape", "client.mode.exit")

-- Tabs
rex.bind(leader .. ">shift+n", "client.tab.new")
rex.bind(leader .. ">c", "client.tab.new")
rex.bind(leader .. ">,", "client.tab.rename")
rex.bind(leader .. ">n", "client.tab.next")
rex.bind(leader .. ">p", "client.tab.previous")
rex.bind(leader .. ">1", "client.tab.goto", { index = 1 })
rex.bind(leader .. ">2", "client.tab.goto", { index = 2 })
rex.bind(leader .. ">3", "client.tab.goto", { index = 3 })
rex.bind(leader .. ">4", "client.tab.goto", { index = 4 })
rex.bind(leader .. ">5", "client.tab.goto", { index = 5 })
rex.bind(leader .. ">6", "client.tab.goto", { index = 6 })
rex.bind(leader .. ">7", "client.tab.goto", { index = 7 })
rex.bind(leader .. ">8", "client.tab.goto", { index = 8 })
rex.bind(leader .. ">9", "client.tab.goto", { index = 9 })

rex.bind(leader .. ">shift+h", "pane.move.left")
rex.bind(leader .. ">shift+j", "pane.move.down")
rex.bind(leader .. ">shift+k", "pane.move.up")
rex.bind(leader .. ">shift+l", "pane.move.right")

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
rex.bind(leader .. ">z", "pane.zoom")

-- Pane Resize
rex.bind(leader .. ">=", "pane.balance")
rex.bind(leader .. ">shift+,", "pane.resize", { amount = 5, direction = "left" })
rex.bind("repeat/shift+,", "pane.resize", { amount = 5, direction = "left" })
rex.bind(leader .. ">shift+.", "pane.resize", { amount = 5, direction = "right" })
rex.bind("repeat/shift+.", "pane.resize", { amount = 5, direction = "right" })
rex.bind(leader .. ">-", "pane.resize", { amount = 5, direction = "down" })
rex.bind("repeat/-", "pane.resize", { amount = 5, direction = "down" })
rex.bind(leader .. ">shift+=", "pane.resize", { amount = 5, direction = "up" })
rex.bind("repeat/shift+=", "pane.resize", { amount = 5, direction = "up" })
rex.bind(leader .. ">[", "pane.copy_mode.enter")
rex.bind(leader .. ">]", "pane.paste")

-- Send prefix key to the program
rex.bind(leader .. ">a", "pane.send_key", { key = leader })

-- Config
rex.bind(leader .. ">r", "client.config.reload")

-- Last tab (tmux `last-window`)
rex.action({
	name = "last_window",
	title = "Toggle Last Window",
	run = function(ctx, args)
		local view, err = rex.session.view({})
		if err ~= nil then
			error(err, 0)
		end
		local result, rerr = rex.call("focus_history.reverse", {
			not_window_id = view.active_window_id,
		})
		if rerr ~= nil then
			error(rerr, 0)
		end
		-- No other window has been focused yet.
		if not result.reversed then
			return
		end

		for index, window in ipairs(view.windows) do
			if window.window_id == result.window_id then
				rex.client.queue("client.tab.goto", { index = index })
			end
		end
	end,
})
rex.bind(leader .. ">ctrl+a", "last_window")
