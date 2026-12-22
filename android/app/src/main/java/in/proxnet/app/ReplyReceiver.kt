package `in`.proxnet.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.webkit.CookieManager
import androidx.core.app.RemoteInput
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

/** Sends a reply typed in a chat notification, using the session the app is signed in with. */
class ReplyReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val threadId = intent.getStringExtra(ChatNotifications.EXTRA_THREAD) ?: return
        val messageId = intent.getStringExtra(ChatNotifications.EXTRA_MESSAGE)
        val text = RemoteInput.getResultsFromIntent(intent)
            ?.getCharSequence(ChatNotifications.KEY_REPLY)?.toString()?.trim()
        if (text.isNullOrEmpty()) return

        val app = context.applicationContext
        val pending = goAsync()
        Thread {
            try {
                val problem = send(threadId, text)
                ChatNotifications.showReply(
                    app, threadId, messageId,
                    if (problem == null) text else "Not sent: \"$text\". $problem"
                )
                // Replying means the message above it was read.
                if (problem == null && !messageId.isNullOrEmpty()) {
                    try {
                        post("/api/jobs/chat/$threadId/read", JSONObject().put("messageId", messageId))
                    } catch (e: Exception) {
                        android.util.Log.w("ProxNetAndroid", "Could not mark the chat read: ${e.message}")
                    }
                }
            } finally {
                pending.finish()
            }
        }.start()
    }

    /** Null when sent, otherwise what to tell the person. */
    private fun send(threadId: String, text: String): String? {
        // The same ID on both attempts, so a lost answer cannot post the message twice.
        val body = JSONObject().put("threadId", threadId).put("id", UUID.randomUUID().toString()).put("body", text)
        repeat(2) {
            try {
                return when (post("/api/jobs/chat/send", body)) {
                    in 200..299 -> null
                    401 -> "Open ProxNet and sign in."
                    403 -> "This chat is closed."
                    else -> "Open the chat to try again."
                }
            } catch (e: Exception) {
                android.util.Log.w("ProxNetAndroid", "Reply attempt failed: ${e.message}")
            }
        }
        return "Check your connection, then open the chat to try again."
    }

    private fun post(path: String, body: JSONObject): Int {
        val connection = URL(MainActivity.HOME + path).openConnection() as HttpURLConnection
        try {
            connection.requestMethod = "POST"
            connection.connectTimeout = 4000
            connection.readTimeout = 8000
            connection.instanceFollowRedirects = false
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            CookieManager.getInstance().getCookie(MainActivity.HOME)?.let { connection.setRequestProperty("Cookie", it) }
            connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            return connection.responseCode
        } finally {
            connection.disconnect()
        }
    }
}
