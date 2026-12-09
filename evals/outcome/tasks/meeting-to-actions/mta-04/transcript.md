# Snoozly incident review: overnight data sync outage

Date: Wednesday 2 December 2026
Attendees: Alex Example (CEO), Priya Example (engineering), Taylor Example (support), Riley Example (customer success), plus one person dialling in whose name was not captured (shown as Speaker 5)
Format: timestamped auto-transcript, some crosstalk

[00:00:08] Alex: Thanks for jumping on. Quick framing. Last night between roughly 1 and 6 in the morning UK time, sleep data from about a third of users was not syncing. Priya, can you walk us through it?
[00:00:26] Priya: Yes. At about ten past one a deploy to the ingestion service went out with a bad config. The queue consumer was pointing at a staging topic. So data was accepted by the app, but it was being dropped on the floor.
[00:00:50] Riley: Dropped as in lost, or dropped as in delayed?
[00:00:54] Priya: Lost, for the ones that were not retried. The app keeps data on the phone for forty-eight hours, so most users will re-sync once they open it. We think.
[00:01:06] Alex: We think?
[00:01:08] Priya: Android has a bug where the local copy gets cleared on a successful acknowledgement, and we were acknowledging. So for Android users on the affected shard the data may be gone.
[00:01:26] Taylor: How many Android users is that?
[00:01:29] Priya: I don't have the number. Roughly four thousand nights across maybe nine hundred users. I'll get an exact count.
[00:01:40] Alex: Okay. When did we find out?
[00:01:44] Priya: An alert fired at about ten to six, the queue depth alert. Which is the wrong alert, it should have been the drop rate. We fixed the config at six twenty.
[00:02:02] Riley: And customers noticed at what point?
[00:02:06] Taylor: The first ticket came in at seven fifteen. By nine we had thirty-one. Most of them are "my sleep score is blank for last night".
[00:02:20] Alex: So we've resolved it, the cause is understood, and we have an unknown amount of data loss on Android.
[00:02:30] Priya: Yes. Resolved, cause understood, scope is the open bit.
[00:02:38] Riley: Can I ask what we are telling customers? Because I've got three accounts asking me directly.
[00:02:46] Alex: Let's come to comms in a second. First the why. Priya, why did the deploy go out with the wrong topic?
[00:02:56] Priya: The config is a single file with the staging and production values side by side and someone, which was me, commented the wrong line. And there's no check in CI.
[00:03:12] Alex: Okay, no blame. We need a check in CI. What would it be?
[00:03:18] Priya: A validation step that fails the deploy if the topic name has staging in it for the production environment. Half a day of work.
[00:03:30] Alex: Do it. Priya, can you add that?
[00:03:34] Priya: Yes. I'll have it in by tomorrow evening.
[00:03:40] Alex: Good. That's decided, then. And the alerting.
[00:03:46] Priya: We should add a drop rate alert and set sensible thresholds. And page someone, not just post to the channel.
[00:03:56] Speaker 5: I can take the alert thresholds. I've done this before.
[00:04:02] Alex: Great, thanks.
[00:04:06] Taylor: Sorry, who was that?
[00:04:08] Alex: Ha, I couldn't see. Doesn't matter, we'll sort it out.
[00:04:14] Priya: The thresholds need to be in before the weekend ideally, but I don't want to promise that.
[00:04:22] Alex: Okay. Ideally before the weekend.
[00:04:28] Riley: Okay comms. For the customers on the affected shard. Do we email them?
[00:04:36] Alex: I think we have to. Honest and fast. Riley, draft an email to the affected users, apologise, say what happened, say Android users might have lost a night or two.
[00:04:52] Riley: Okay. How many are we talking?
[00:04:55] Taylor: All affected shard users is about eleven thousand.
[00:05:00] Alex: Right. Eleven thousand. Yes, email. That's the plan. Riley, I'd like it to go out today.
[00:05:10] Riley: Today. Understood.
[00:05:14] Priya: Can I add that the email should only go to the Android users who really lost data? We'll know that once I've got the count.
[00:05:24] Taylor: That's a smaller group. Why would we email the iOS people?
[00:05:30] Alex: Because they saw a blank score. They'll wonder.
[00:05:36] Taylor: But most of them re-synced. They'll see their data back this morning. Emailing eleven thousand people to say "something happened" when it's already fixed for most of them might cause more worry than it solves.
[00:05:52] Riley: That's fair. We'd also get a spike of tickets.
[00:05:58] Alex: Hmm. Okay. I'm going to change that. Email only the Android users who lost data, once Priya has the list. Everyone else gets an in-app message tomorrow that says there was a sync problem and it's fixed. No email to the rest.
[00:06:20] Riley: So the email is no longer today. It depends on Priya's list.
[00:06:26] Alex: Right. So Priya, the exact list of affected Android users, by end of day tomorrow.
[00:06:34] Priya: Tomorrow end of day, yes. That works with the CI check, though it will be tight.
[00:06:44] Alex: Okay. And the in-app message, who does that?
[00:06:50] Taylor: I can write the words.
[00:06:53] Alex: Great, Taylor writes it. And somebody has to actually put it in the app.
[00:07:00] Priya: That's me or Jordan. Jordan's off today.
[00:07:06] Alex: Okay. We'll work it out.
[00:07:12] Riley: What do I tell the three accounts right now?
[00:07:16] Alex: Tell them the truth. Outage last night, fixed by 6:20, we're confirming which users lost data, and we'll write to anyone affected by end of the week.
[00:07:30] Riley: By end of the week, okay. I'll call them this afternoon.
[00:07:38] Taylor: Should we refund the people who lost data? Like a free month?
[00:07:44] Alex: I don't want to decide that until we know the numbers. Let's see how many.
[00:07:50] Riley: Maybe a month free for the Android ones. It would soften it.
[00:07:56] Taylor: Or just credit the nights, like extend trials.
[00:08:02] Alex: Could be. Parked until Priya has the count.
[00:08:10] Priya: Another thing. Should we publish a status page? We don't have one. This would have been a good use of it.
[00:08:20] Alex: Yes, we should. It's a good idea. I don't know who'd set it up or when.
[00:08:28] Taylor: There are hosted ones, a few minutes to set up.
[00:08:34] Riley: Maybe I can look at that.
[00:08:38] Alex: Maybe, okay. We'll see.
[00:08:44] Speaker 5: Hey, can I also say, on Android, we should patch the clearing-on-ack bug. That's what makes this unrecoverable.
[00:08:54] Priya: Agreed. That's the real fix. It's a bigger change though. It touches the sync client.
[00:09:02] Alex: Then do it properly. Next sprint, Priya?
[00:09:08] Priya: Next sprint starts Monday. I can fit it in, I think.
[00:09:14] Alex: Okay, next sprint.
[00:09:18] Taylor: And the retros? Are we doing a written postmortem?
[00:09:24] Alex: Yes, written, short, blameless. Internal for now.
[00:09:30] Priya: I can draft it but not before Friday.
[00:09:34] Alex: Fine. By the end of next week then.
[00:09:38] Priya: By end of next week, yes.
[00:09:44] Riley: One last question. Do we publish it externally?
[00:09:50] Alex: Let's see how the internal one reads. Not a decision for today.
[00:09:56] Taylor: Okay.
[00:10:00] Alex: Thanks all. That was a useful one.
