package `in`.proxnet.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.core.app.RemoteInput

/** One notification per chat, holding its latest messages, with a Reply button. Several chats are grouped. */
object ChatNotifications {
    const val CHANNEL_ID = "proxnet_messages"
    const val EXTRA_THREAD = "threadId"
    const val EXTRA_MESSAGE = "messageId"
    const val KEY_REPLY = "reply"
    private const val GROUP = "proxnet_chats"
    private const val CHAT_ID = 1
    private const val SUMMARY_ID = 2

    /** The chat on screen right now. Its messages need no notification. */
    @Volatile var visibleThread: String? = null

    private fun tag(threadId: String) = "chat-$threadId"
    private fun manager(context: Context) =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(CHANNEL_ID, "ProxNet Messages", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Chat messages and referral updates"
            enableLights(true)
            enableVibration(true)
            setSound(
                RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
                AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .build()
            )
        }
        manager(context).createNotificationChannel(channel)
    }

    @Synchronized
    fun showMessage(context: Context, threadId: String, messageId: String?, sender: String, text: String) {
        if (threadId == visibleThread) return
        val style = currentStyle(context, threadId) ?: newStyle()
        val person = Person.Builder().setName(sender).setKey(threadId).build()
        style.addMessage(text, System.currentTimeMillis(), person)
        post(context, threadId, messageId, style, silent = false)
    }

    /** After a reply from the notification. It must be posted again, or Android keeps showing a spinner. */
    @Synchronized
    fun showReply(context: Context, threadId: String, messageId: String?, text: String) {
        val style = currentStyle(context, threadId) ?: newStyle()
        style.addMessage(text, System.currentTimeMillis(), null as Person?)
        post(context, threadId, messageId, style, silent = true)
    }

    /** Called when the chat is opened in the app. */
    @Synchronized
    fun clear(context: Context, threadId: String) {
        val manager = manager(context)
        manager.cancel(tag(threadId), CHAT_ID)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            // Android does not remove the group header when the app clears the last chat in it.
            val others = manager.activeNotifications.any { it.id == CHAT_ID && it.tag != tag(threadId) }
            if (!others) manager.cancel(SUMMARY_ID)
        }
    }

    private fun newStyle() = NotificationCompat.MessagingStyle(Person.Builder().setName("You").build())

    private fun currentStyle(context: Context, threadId: String): NotificationCompat.MessagingStyle? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return null
        val active = manager(context).activeNotifications.firstOrNull { it.tag == tag(threadId) && it.id == CHAT_ID }
        return active?.let { NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(it.notification) }
    }

    private fun post(
        context: Context,
        threadId: String,
        messageId: String?,
        style: NotificationCompat.MessagingStyle,
        silent: Boolean
    ) {
        ensureChannel(context)
        val manager = manager(context)
        manager.notify(tag(threadId), CHAT_ID, build(context, threadId, messageId, style, silent))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            val summary = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle("ProxNet")
                .setContentText("New messages")
                .setContentIntent(openIntent(context, "/chats", 0))
                .setGroup(GROUP)
                .setGroupSummary(true)
                .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
                .setAutoCancel(true)
                .build()
            manager.notify(SUMMARY_ID, summary)
        }
    }

    private fun build(
        context: Context,
        threadId: String,
        messageId: String?,
        style: NotificationCompat.MessagingStyle,
        silent: Boolean
    ): Notification {
        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(0xFF0A66C2.toInt())
            .setStyle(style)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setGroup(GROUP)
            .setSilent(silent)
            .setContentIntent(openIntent(context, "/jobs/chat/$threadId", threadId.hashCode()))
        // Typing inside a notification needs Android 7 or later.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            builder.addAction(replyAction(context, threadId, messageId))
        }
        return builder.build()
    }

    private fun replyAction(context: Context, threadId: String, messageId: String?): NotificationCompat.Action {
        val intent = Intent(context, ReplyReceiver::class.java)
            .putExtra(EXTRA_THREAD, threadId)
            .putExtra(EXTRA_MESSAGE, messageId)
        // Android writes the typed text into this intent, so it has to be mutable. It names its receiver explicitly.
        val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
        val pending = PendingIntent.getBroadcast(
            context, threadId.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or mutable
        )
        return NotificationCompat.Action.Builder(R.drawable.ic_notification, "Reply", pending)
            .addRemoteInput(RemoteInput.Builder(KEY_REPLY).setLabel("Message").build())
            .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
            .setShowsUserInterface(false)
            .build()
    }

    fun openIntent(context: Context, url: String, requestCode: Int): PendingIntent {
        val intent = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("url", url)
        return PendingIntent.getActivity(
            context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}
