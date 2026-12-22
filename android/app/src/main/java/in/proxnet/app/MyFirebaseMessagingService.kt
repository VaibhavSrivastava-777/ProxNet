package `in`.proxnet.app

import android.app.NotificationManager
import android.content.Context
import android.media.RingtoneManager
import androidx.core.app.NotificationCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class MyFirebaseMessagingService : FirebaseMessagingService() {

    /**
     * Chat messages arrive without a notification part, so they come here even when the app is closed.
     * Other pushes come here only while the app is open. Android shows them itself the rest of the time.
     */
    override fun onMessageReceived(remoteMessage: RemoteMessage) {
        val data = remoteMessage.data
        val title = remoteMessage.notification?.title ?: data["title"] ?: "ProxNet"
        val body = remoteMessage.notification?.body ?: data["body"] ?: ""
        val threadId = data["threadId"]

        if (data["type"] == "chat_message" && !threadId.isNullOrEmpty()) {
            ChatNotifications.showMessage(this, threadId, data["messageId"], data["senderAlias"] ?: title, data["text"] ?: body)
        } else {
            showGeneral(title, body, data["url"] ?: "/")
        }
    }

    private fun showGeneral(title: String, body: String, url: String) {
        ChatNotifications.ensureChannel(this)
        val id = (System.currentTimeMillis() and 0xFFFFFFF).toInt()
        val notification = NotificationCompat.Builder(this, ChatNotifications.CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(0xFF0A66C2.toInt())
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION))
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setContentIntent(ChatNotifications.openIntent(this, url, id))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()
        (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(id, notification)
    }
}
