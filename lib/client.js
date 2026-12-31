// @local/dsh-firered-ctc-speech — 浏览器端（client half）
//
// 用途：把「切换到其他窗口就中止录音」变成可配置行为，并把开关放进插件页面。
//
// 行为来源：DSH 内置语音输入组件（@deepseek-ai/dsh-experimental-client-ui-voice-input）
// 在 useEffect 中注册 window `blur` 与 document `visibilitychange` 监听，窗口失焦时
// 直接 cancel() 正在进行的录音。该逻辑在官方编译产物里写死，第三方插件无法通过
// 服务配置覆盖，因此这里做两件事：
//   1. 在插件 apply 期间包装 window/document 的 addEventListener：当语音输入模块注册
//      blur / visibilitychange 监听时，用包装函数替代原函数；开关「切窗继续录音」开启时
//      包装函数直接吞掉事件，不再触发内部 cancel。关闭时恢复原行为。
//   2. 通过 `plugins.detail.section` 插槽，在语音输入插件页（以及本插件页）底部渲染
//      「录音行为」卡片，提供开关，状态存 localStorage。
//
// 本文件是打包产物格式的浏览器 bundle：注册到 window.__ModuleLoader__，
// 工厂函数内通过 require() 解析平台种子模块（react 等），与官方 client.js 结构一致。

window.__ModuleLoader__.load({
	id: "@local/dsh-firered-ctc-speech",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		let react = require("react");
		let jsxr = require("react/jsx-runtime");

		const NS = "dshFireredSpeech";
		const KEY = "dsh-firered:keepOnBlur";
		const DEBUG_KEY = "dsh-firered:debug";
		const MARK = "__dshFireredVoicePatch";
		const VOICE_PKGS = [
			"@deepseek-ai/dsh-experimental-voice-input-bundle",
			"@local/dsh-firered-ctc-speech",
		];

		const zh = {
			title: "录音行为",
			keepLabel: "切换到其他窗口时继续录音",
			keepHint: "关闭后恢复 DSH 默认行为：窗口失焦立即中止录音。",
			on: "开",
			off: "关",
		};
		const en = {
			title: "Recording behavior",
			keepLabel: "Keep recording when switching windows",
			keepHint: "Off restores DSH default: recording aborts as soon as the window loses focus.",
			on: "On",
			off: "Off",
		};

		/** 读取开关状态；未设置时默认开启（用户抱怨的就是切窗中止）。 */
		function keepOnBlur() {
			try {
				const value = localStorage.getItem(KEY);
				return value === null ? true : value === "1";
			} catch {
				return true;
			}
		}

		function setKeepOnBlur(value) {
			try {
				localStorage.setItem(KEY, value ? "1" : "0");
			} catch {
				/* 忽略存储失败 */
			}
		}

		function debugOn() {
			try {
				return localStorage.getItem(DEBUG_KEY) === "1";
			} catch {
				return false;
			}
		}

		function log(...args) {
			if (!debugOn()) return;
			try {
				console.debug("[dsh-firered]", ...args);
			} catch {
				/* 忽略 */
			}
		}

		/** 监听注册时的调用栈是否来自语音输入组件模块。 */
		function fromVoiceInput() {
			try {
				const stack = new Error().stack || "";
				return /voice-input/i.test(stack);
			} catch {
				return false;
			}
		}

		/**
		 * 包装 window / document 的 addEventListener：
		 * 只拦截语音输入模块注册的 blur / visibilitychange，其它监听原样透传。
		 */
		function installListenerGuard() {
			if (window[MARK]) return;
			const state = (window[MARK] = { intercepted: 0, suppressed: 0 });

			const wrap = (target) => {
				const original = target.addEventListener.bind(target);
				target.addEventListener = function (type, listener, options) {
					try {
						if (
							(type === "blur" || type === "visibilitychange") &&
							typeof listener === "function" &&
							fromVoiceInput()
						) {
							state.intercepted += 1;
							log("intercepted", type, "listener from voice-input");
							const wrapped = function (event) {
								if (keepOnBlur()) {
									state.suppressed += 1;
									return;
								}
								return listener.call(this, event);
							};
							return original(type, wrapped, options);
						}
					} catch {
						/* 包装失败时退回原始行为 */
					}
					return original(type, listener, options);
				};
			};

			wrap(window);
			wrap(document);
			log("listener guard installed");
		}

		/** 插件页底部的「录音行为」区块。 */
		function BehaviorSection({ t }) {
			const [keep, setKeep] = react.useState(() => keepOnBlur());

			react.useEffect(() => {
				const onChange = () => setKeep(keepOnBlur());
				window.addEventListener("dsh-firered:changed", onChange);
				return () => window.removeEventListener("dsh-firered:changed", onChange);
			}, []);

			const tr = (key, fallback) => {
				try {
					return typeof t === "function" ? t(key) : fallback;
				} catch {
					return fallback;
				}
			};

			const toggle = () => {
				const next = !keep;
				setKeep(next);
				setKeepOnBlur(next);
				try {
					window.dispatchEvent(new Event("dsh-firered:changed"));
				} catch {
					/* 忽略 */
				}
				log("keepOnBlur =", next);
			};

			const cardStyle = {
				border: "0.5px solid var(--dsw-alias-border-l1)",
				borderRadius: "10px",
				padding: "16px",
				marginTop: "16px",
			};
			const titleStyle = {
				fontSize: "14px",
				fontWeight: 600,
				color: "var(--dsw-alias-label-primary)",
				margin: "0 0 12px",
			};
			const rowStyle = {
				display: "flex",
				flexDirection: "column",
				alignItems: "flex-start",
				gap: "10px",
			};
			const labelStyle = {
				fontSize: "13px",
				color: "var(--dsw-alias-label-primary)",
				margin: 0,
			};
			const hintStyle = {
				fontSize: "12px",
				color: "var(--dsw-alias-label-secondary)",
				margin: "6px 0 0",
			};
			const switchStyle = {
				width: "40px",
				height: "22px",
				borderRadius: "11px",
				border: "none",
				cursor: "pointer",
				backgroundColor: keep
					? "var(--dsw-alias-accent-primary, #4d6bfe)"
					: "var(--dsw-alias-bg-tertiary, #3a3a46)",
				position: "relative",
				flex: "none",
				padding: 0,
			};
			const knobStyle = {
				width: "18px",
				height: "18px",
				borderRadius: "50%",
				backgroundColor: "#fff",
				position: "absolute",
				top: "2px",
				left: keep ? "20px" : "2px",
				transition: "left 0.15s ease",
			};

			return jsxr.jsxs("section", {
				style: cardStyle,
				"data-plugin": "dsh-firered-speech",
				children: [
					jsxr.jsx("p", { style: titleStyle, children: tr("title", zh.title) }),
					jsxr.jsxs("div", {
						style: rowStyle,
						children: [
							jsxr.jsxs("div", {
								children: [
									jsxr.jsx("p", { style: labelStyle, children: tr("keepLabel", zh.keepLabel) }),
									jsxr.jsx("p", { style: hintStyle, children: tr("keepHint", zh.keepHint) }),
								],
							}),
							jsxr.jsxs("div", {
								style: { display: "flex", alignItems: "center", gap: "10px" },
								children: [
									jsxr.jsx("button", {
										type: "button",
										role: "switch",
										"aria-checked": keep,
										"aria-label": tr("keepLabel", zh.keepLabel),
										title: keep ? tr("on", zh.on) : tr("off", zh.off),
										onClick: toggle,
										style: switchStyle,
										children: jsxr.jsx("span", { style: knobStyle }),
									}),
									jsxr.jsx("span", {
										style: { fontSize: "12px", color: "var(--dsw-alias-label-secondary)" },
										children: keep ? tr("on", zh.on) : tr("off", zh.off),
									}),
								],
							}),
						],
					}),
				],
			});
		}

		const MODEL_API = "/dsh-firered-ctc-speech";
		const modelBtnStyle = {
			display: "inline-flex",
			alignItems: "center",
			justifyContent: "center",
			gap: "5px",
			minWidth: 28,
			height: 28,
			padding: "0 8px",
			border: "1px solid rgba(128,128,128,0.35)",
			borderRadius: 8,
			background: "transparent",
			color: "inherit",
			font: "inherit",
			fontSize: 12,
			lineHeight: 1,
			whiteSpace: "nowrap",
			cursor: "pointer",
		};

		/**
		 * 输入框右下角的语音模型开关：已加载时点击卸载（释放显存），
		 * 已卸载时点击重新加载。
		 */
		function ModelToggle() {
			const [state, setState] = react.useState({ loaded: false, phase: "unknown", busy: false });
			const [pending, setPending] = react.useState(false);
			const [error, setError] = react.useState("");
			const alive = react.useRef(true);
			const refresh = react.useCallback(async () => {
				try {
					const res = await fetch(MODEL_API + "/status", { cache: "no-store" });
					if (!res.ok) throw new Error("HTTP " + res.status);
					const data = await res.json();
					if (alive.current) {
						setState(data);
						setError("");
					}
				} catch (e) {
					if (alive.current) setError(String((e && e.message) || e));
				}
			}, []);
			react.useEffect(() => {
				alive.current = true;
				refresh();
				const timer = setInterval(refresh, 3000);
				const onVisible = () => {
					if (!document.hidden) refresh();
				};
				document.addEventListener("visibilitychange", onVisible);
				return () => {
					alive.current = false;
					clearInterval(timer);
					document.removeEventListener("visibilitychange", onVisible);
				};
			}, [refresh]);
			const loaded = state.loaded === true || state.phase === "ready";
			const loading = state.phase === "waking" || state.phase === "loading" || state.phase === "downloading" || state.phase === "checking";
			const busy = pending || loading;
			const onToggle = async () => {
				if (busy) return;
				setPending(true);
				setError("");
				try {
					const action = loaded ? "unload" : "load";
					const res = await fetch(MODEL_API + "/" + action, { method: "POST", cache: "no-store" });
					const data = await res.json().catch(() => null);
					if (!res.ok) throw new Error((data && data.error) || "HTTP " + res.status);
					if (alive.current && data) setState(data);
				} catch (e) {
					if (alive.current) setError(String((e && e.message) || e));
				} finally {
					if (alive.current) {
						setPending(false);
						refresh();
					}
				}
			};
			let label;
			let title;
			if (loading) {
				label = "语音模型 加载中…";
				title = "正在把语音模型加载到显卡";
			} else if (loaded) {
				label = "语音模型 已加载";
				title = "点击卸载语音模型，释放显存（下次录音会自动重新加载）";
			} else {
				label = "语音模型 已卸载";
				title = "点击加载语音模型到显存";
			}
			if (error) title += "（" + error + "）";
			const dotColor = loaded ? "#3fb950" : loading ? "#d29922" : "#8b949e";
			return jsxr.jsxs("button", {
				type: "button",
				"data-plugin": "dsh-firered-model-toggle",
				onClick: onToggle,
				disabled: busy,
				title,
				"aria-label": title,
				style: Object.assign({}, modelBtnStyle, busy ? { opacity: 0.65, cursor: "default" } : null),
				children: [
					jsxr.jsx("span", {
						style: {
							width: 7,
							height: 7,
							borderRadius: "50%",
							background: dotColor,
							flex: "none",
						},
					}),
					jsxr.jsx("span", { children: label }),
				],
			});
		}

		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, { zh, en }), "dsh-firered: locale");

			ctx.effect(() => {
				try {
					installListenerGuard();
				} catch (error) {
					log("listener guard failed", error);
				}
				return () => {
					try {
						delete window[MARK];
					} catch {
						/* 忽略 */
					}
				};
			}, "dsh-firered: listener guard");

			try {
				ctx.effect(
					() =>
						ctx.slots.inject("plugins.detail.section", () => {
							const dispose = ctx.slots.register(
								{
									name: "plugins.detail.section",
									id: "dsh-firered-behavior",
									locale: NS,
									order: 20,
								},
								BehaviorSection,
							);
							return () => {
								dispose();
							};
						}),
					"dsh-firered: behavior section",
				);
			} catch (error) {
				log("behavior section failed", error);
			}

			try {
				ctx.effect(
					() =>
						ctx.slots.inject("conversation.composer.dock", () => {
							const dispose = ctx.slots.register(
								{
									name: "conversation.composer.dock",
									id: "dsh-firered-model-toggle",
									order: 2,
								},
								ModelToggle,
							);
							return () => dispose();
						}),
					"dsh-firered: model toggle",
				);
			} catch (error) {
				log("model toggle failed", error);
			}
		}

		exports.apply = apply;
		exports.inject = ["slots", "locale"];
		return module.exports;
	},
});
