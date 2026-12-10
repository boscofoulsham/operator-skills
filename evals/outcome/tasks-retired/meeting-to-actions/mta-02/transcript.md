# Snoozly churn review (auto-transcript, no timestamps)

Attendees: Alex Example, Taylor Example (support), Riley Example (customer success), Jordan Example (design)
Note from the recording tool: the meeting date was not captured.

Alex: Okay, we're all here. This is the churn review. Taylor, you pulled the cancellation reasons?

Taylor: Yes. So I went through the last ninety days of cancellations, about four hundred and twenty. I tagged them by hand, which took forever, so some of the tags are fuzzy.
Riley: Which is the biggest bucket?
Taylor: "Didn't see the value in the first week" is thirty-eight per cent. Then "battery drain on my phone", which is about twenty-two. Then price, fifteen. Then "I stopped wearing the band", twelve. And the rest is a mix.
Alex: Battery drain is a real number. Is that us or is it the band?
Taylor: Both, honestly. People are saying the phone app drains overnight, not the band.
Riley: That's the background sync. Priya said she could cut the sync frequency but it affects the accuracy of the sleep stages.
Alex: Priya isn't here, so let's not decide anything on sync. Park it for her.
Jordan: Can I go back to the value in week one? That's the biggest one and it's literally the onboarding I'm redesigning.
Alex: Yes. Jordan, what do you think is happening?
Jordan: People get no insights until night three at the earliest. They open the app on day two, see an empty graph, and leave.
Taylor: Right, and I see it in the tickets. "Is it working?" is our most common ticket in the first week.
Riley: We could send a day-two email that says "your first insight is coming tonight". Would that help?
Jordan: Or an in-app thing. Like a little progress card, "night one of three".
Alex: Both are good. Let's do the in-app card first, it's less spammy. Jordan, can you spec it?
Jordan: Yes, I'll spec it by Wednesday.
Alex: Great. And the email we hold.
Riley: Okay, holding the email.
Taylor: Sorry, crosstalk, I missed that, we hold the email or we send it?
Alex: Hold it. Card only for now.
Taylor: Got it.
Riley: Next, win-back. We have about four hundred churned users. I think we should email them a discount, thirty per cent off for three months.
Alex: Yes, I like that. Cheap to try. Let's do it, thirty per cent, send it to everyone who cancelled in the last ninety days.
Riley: I'll draft the email.
Taylor: Wait, can I flag something? A lot of the ones who cancelled for battery drain will just churn again, and we'd be training people to cancel to get a discount.
Alex: Hm. That's true. We had that problem at my last company, people cancelled just to get the coupon.
Riley: But that's a fairly small risk with four hundred people, right?
Taylor: It's not the four hundred. It's what happens the next time. They'll talk about it on the forum.
Alex: Okay. I'm changing my mind. No discount. Instead we send a short survey to the churned users, three questions, asking what would bring them back. Then we decide on an offer with real data.
Riley: That's less exciting but fine. I'll turn the email into a survey invite.
Alex: Yes. Survey, not discount. That's the call.
Taylor: I think that's right.
Jordan: Sorry, going back, are we still going with the discount for the ones who said price?
Alex: No. Nobody gets a discount until the survey is back.
Jordan: Okay.
Riley: When do you want the survey out?
Alex: Before the end of the month.
Riley: Okay, I'll aim for that.
Alex: And the survey tool. Do we have one or do we need to buy one?
Taylor: We have a free form tool, I think. It doesn't do conditional questions, though.
Riley: Three questions doesn't need conditional.
Alex: Right. Fine, use the free one.
Taylor: Someone needs to set up the account and connect it to the churned user list, which means an export from the database.
Alex: Yes. Someone needs to export the list of churned users, cleaned for people who opted out of email.
Riley: That's an engineering thing, I can't run that query.
Taylor: I can write the query but I can't run it on production.
Alex: Right. Well. Okay.
Riley: I mean, I could ask Priya.
Alex: Hm, I'd rather not commit her without asking.
Riley: Fine.
Jordan: Can I raise something different? I've been wondering about the idea of a sleep coach. Like a human who messages you in the first week. Basically a concierge onboarding.
Alex: Interesting. How would it work?
Jordan: A part-time person, a sleep coach, looks at your first three nights and sends a personal note.
Taylor: That would be great for the "value in week one" problem. It doesn't scale though.
Riley: Could do it for premium only.
Alex: It's a nice idea. I'm not going to decide today. Jordan, can you write a half-page on how it would work and what it would cost? We'll look at it in a couple of weeks.
Jordan: Sure, I'll put a half-page together. In two weeks.
Alex: Not a decision, to be clear. Just a look.
Jordan: Understood.
Taylor: Okay can I mention the cancellation flow itself? Right now you have to email support to cancel on Android.
Alex: What? Why?
Taylor: Because Google Play handles it and we don't link to it. People email us angry.
Riley: That's a legal risk too, in the UK and EU, it should be easy to cancel.
Alex: Right, that needs fixing. Taylor, can you find out what exactly the requirement is?
Taylor: Maybe I can look at it. I'm not sure I'm the right person, it's more of a legal thing, but I can have a read.
Alex: Okay, great. Someone check that. Thanks Taylor.
Riley: I'd want it fixed before the new year if it is a legal thing.
Alex: Agreed, in principle. We'll see what Taylor finds.
Jordan: Are we writing down the battery thing for Priya?
Alex: Yes. Riley, you tell Priya about the battery sync tradeoff, ask her for options, by next Monday.
Riley: By Monday, okay.
Alex: Right, good session. Also Taylor, please keep tagging the cancellations going forward, but use a fixed list of tags this time so they're not fuzzy.
Taylor: I'll set up the tag list. I'll do that this week.
Alex: Thanks everyone.
Riley: Oh, quickly, one more. Who is going to write up the summary of this for the wider team?
Alex: Whoever has time. Let's see.
Riley: Ha. Okay.
