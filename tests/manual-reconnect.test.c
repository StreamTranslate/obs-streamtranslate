#include <libwebsockets.h>
static struct lws *loopback_connect(const struct lws_client_connect_info *);
#define lws_client_connect_via_info loopback_connect
#include "../plugin.c"
#undef lws_client_connect_via_info
#include <assert.h>

static struct lws *loopback_connect(const struct lws_client_connect_info *source)
{
    struct lws_client_connect_info ci = *source;
    ci.port = 18806;
    ci.ssl_connection = 0;
    ci.address = ci.host = "127.0.0.1";
    return lws_client_connect_via_info(&ci);
}

static const char *name(void *data) { (void)data; return "Reconnect QA"; }
static void headless_ui(obs_task_t task, void *param, bool wait) { (void)wait; task(param); }

static void send_frames(struct st_filter *f, int count)
{
    float left[480], right[480]={0};
    for (int i=0; i<480; ++i) left[i] = 0.02f*sinf(i*0.3f);
    struct obs_audio_data a={.data={(uint8_t*)left,(uint8_t*)right},.frames=480};
    while (count--) {
        a.timestamp=os_gettime_ns();
        st_filter_audio(f,&a);
        os_sleep_ms(10);
    }
}

static void wait_for_attempt(struct st_filter *f, uint64_t attempts)
{
    for (int i=0; i<170; ++i) {
        pthread_mutex_lock(&f->qlock);
        bool ready=f->reconnects>=attempts;
        pthread_mutex_unlock(&f->qlock);
        if (ready) return;
        os_sleep_ms(10);
    }
    assert(!"Reconnect must not wait for the old three-second retry deadline");
}

int main(void)
{
    assert(obs_startup("en-US",NULL,NULL));
    obs_set_ui_task_handler(headless_ui);
    struct obs_audio_info ai={.samples_per_sec=48000,.speakers=SPEAKERS_STEREO};
    assert(obs_reset_audio(&ai));
    struct obs_source_info src={.id="qa_audio",.type=OBS_SOURCE_TYPE_INPUT,.output_flags=OBS_SOURCE_AUDIO,.get_name=name};
    obs_register_source(&src);
    obs_source_t *source=obs_source_create_private("qa_audio","Reconnect QA",NULL);
    assert(source);
    obs_data_t *settings=obs_data_create();
    obs_data_set_string(settings,"server","127.0.0.1");
    obs_data_set_string(settings,"plugin_key","local-test-only");
    obs_data_set_int(settings,"mic_mode",2);
    struct st_filter *f=st_create(settings,source);
    wait_for_attempt(f,1);
    os_sleep_ms(120);
    assert(!f->connected); /* server is holding the WebSocket upgrade open */
    st_reconnect_clicked(NULL,NULL,f);
    wait_for_attempt(f,2);
    send_frames(f,55);
    assert(f->connected && f->audio_started);
    st_reconnect_clicked(NULL,NULL,f); /* replace an already-sending socket, too */
    wait_for_attempt(f,3);
    send_frames(f,55);
    assert(f->connected && f->audio_started && f->sending_stereo);
    st_stop_clicked(NULL,NULL,f);
    st_reconnect_clicked(NULL,NULL,f); /* separate button must never override Pause */
    send_frames(f,25);
    assert(st_user_paused(f));
    st_destroy(f);
    obs_data_release(settings);
    obs_source_release(source);
    obs_shutdown();
}
