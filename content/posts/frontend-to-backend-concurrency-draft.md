---
status: draft
title: "前端全栈：理解 Go 并发与 GMP"
date: "2026-11-04"
description: "从 Node.js 事件循环进入 Go 并发，结合五张图理解 GMP、goroutine 的运行与等待，以及工作窃取和 GOMAXPROCS。"
tags: ["服务端"]
---

# Node.js 的并发

nodejs处理并发主要是利用事件循环，这里的事件循环其实和前端的事件循环，有一定的相似之处，<br />
如果你看过并理解这一篇文章：[https://www.jiangxu.net/blog/eventLoop](https://www.jiangxu.net/blog/eventLoop)，那会很容易理解这一点。

其实nodejs处理并发，其实就是可以总结成：

- 能立即处理就立即处理（同步执行）
- 有延时，有阻塞的代码挂起，先不在主线程执行，不阻塞主线程执行别的代码。（异步）

  - 主线程将任务**交给其他线程**去处理，自身立即结束任务的执行转而执行后续代码。
  - 在这种异步模式下，浏览器永不阻塞，从而最大限度的保证了单线程的流畅运行
- 需要注意，浏览器的事件循环跟nodejs事件循环是不一样的。具体我也说不清楚，问AI吧hh。

![Node.js 事件循环：A 等待网络时，主线程可以处理 B](/images/backend-concurrency/feishu/node-event-loop.png)

我们都知道，go语言主打高并发，高性能。那么在go语言中，到底是为什么高性能呢。

# G、M、P 是怎么配合的

［用自己的话解释 G、M、P，重点写为什么有了线程 M，还需要 P。］

![G、M、P 的配合：多个 goroutine 复用少量线程](/images/backend-concurrency/feishu/gmp-model.png)

G 保存执行现场，M 执行代码，P 提供运行 Go 代码所需的资源。图中的两个 P 可以配合两条线程执行 Go 代码，并不固定对应两个 CPU 核。[G、M、P 的官方定义](https://go.dev/src/runtime/HACKING)

# 执行 go f() 之后

［跟着图说一遍：创建一个 G，和让它真正执行，有什么区别。］

![执行 go f() 后，goroutine 从创建到运行](/images/backend-concurrency/feishu/go-statement.png)

新 G 先成为可运行状态，再获得执行机会。调用方与新 G 谁先往下执行，没有固定顺序。[go 语句的语义](https://go.dev/ref/spec#Go_statements)

# G 等待时，线程在做什么

［选一次网络等待举例，再对照会占住 M 的系统调用。］

![G 等待时，M 和 P 如何继续执行任务](/images/backend-concurrency/feishu/goroutine-waiting.png)

挂起 G 后，当前 M/P 可以继续执行别的 G。阻塞系统调用可能连 M 一起占住，此时 P 可以交给其他 M。条件就绪后，还要等调度安排。[网络等待](https://go.dev/src/runtime/netpoll.go) · [系统调用与调度](https://go.dev/src/runtime/proc.go)

# 调度器怎样分配工作

［解释图里为什么要搬走这些 G，再写几句抢占解决的问题。］

![工作窃取：空闲的 P 从另一个 P 的本地队列取任务](/images/backend-concurrency/feishu/work-stealing.png)

搬走的是其他 P 队列里待运行的 G，正在执行或等待条件的 G 不在这次窃取范围。[工作窃取实现](https://go.dev/src/runtime/proc.go) · [抢占与安全点](https://go.dev/src/runtime/preempt.go)

# GOMAXPROCS 限制了什么

［用 GOMAXPROCS = 2 收尾：能否创建 100 个 G？M 能否超过 2 条？］

回看[前面的两个 P](https://bytedance.larkoffice.com/docx/UKzUdBPl1o3goZxk9Nqc2XwUnWh#doxcn4d7lS2RuBP0cCyW8uJ58Eh)，把 G 的数量、M 的数量和同时执行 Go 代码的数量分开理解。

# 参考资料

- [Go 官方 FAQ：为什么使用 goroutine](https://go.dev/doc/faq#goroutines)；[runtime/HACKING](https://go.dev/src/runtime/HACKING) 开头的 Gs, Ms, Ps，用来核对模型定义。
- [runtime.GOMAXPROCS](https://pkg.go.dev/runtime#GOMAXPROCS)；[容器环境下的默认值](https://go.dev/blog/container-aware-gomaxprocs)。区分并行度、线程总量和业务并发限制。
- [《Go 语言原本》9.1](https://golang.design/under-the-hood/zh-cn/part3concurrency/ch09sched/model/)（欧长坤，非 Go 官方）：9.1.2 有 GMP 交互图，9.1.4 有 GM 到 GMP 的对照；接着可看 9.2 工作窃取与 9.9 网络轮询器。
- [《Go 语言设计与实现》6.5](https://draven.co/golang/docs/part3-runtime/ch06-concurrency/golang-goroutine/)：图 6-27 是 GMP 模型，图 6-31 是状态迁移；6.5.4 讲创建，6.5.6 讲触发调度。版本细节以当前官方资料为准。
- [Golang 深入理解 GPM 模型](https://www.bilibili.com/video/BV19r4y1w7Nx/)：先看 P3 模型、P5 go 指令流程、P14 工作窃取。本地 video2text 保存了转写和采样图，原始转写未逐字校订。
