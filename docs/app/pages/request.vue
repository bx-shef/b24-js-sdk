<script setup lang="ts">
// Заявка на разработку: CRM-форма Битрикс24 в iframe страницы-обёртки
// (docs/public/b24-form.html, копия bx-shef/toolsai site/landing/b24-form.html).
// Продукт и тип заявки — b24-js-sdk / dev (тип общий с b24-ui, #44): так сделка в CRM отличается от заявок shef.toolsai.
import { DEV_REQUEST_GOALS, DEV_REQUEST_TYPE } from '~~/shared/devRequest'

const config = useRuntimeConfig()
const route = useRoute()
const { track } = useAnalytics()

const title = 'Заявка на разработку'
const description = 'Нужна интеграция с Битрикс24, доработка, приложение или помощь со SDK — опишите задачу, мы свяжемся с вами.'

useSeoMeta({
  titleTemplate: '%s - JS SDK для Битрикс24',
  title,
  description,
  ogTitle: `${title} - JS SDK для Битрикс24`,
  ogDescription: description
})

// CRM-форма портала — та же, что на offer.bx-shef.by (bx-shef/lp, BriefForm.vue); поменять форму — три значения
// здесь и LOADER в docs/public/b24-form.html.
const FORM = {
  script: 'https://cdn-ru.bitrix24.by/b37817748/crm/form/loader_1.js',
  id: '1',
  secret: '3c735r'
}

// Откуда пришли: ссылки шапки, подвала, главной и чата несут ?source=…, остальное — direct.
const SOURCES = ['header', 'footer', 'home', 'chat']
const source = computed(() => {
  const value = Array.isArray(route.query.source) ? route.query.source[0] : route.query.source
  return value && SOURCES.includes(value) ? value : 'direct'
})

const frameSrc = computed(() => {
  const e = encodeURIComponent
  return `${config.app.baseURL}b24-form.html`
    + `?script=${e(FORM.script)}`
    + `&form=${e(`inline/${FORM.id}/${FORM.secret}`)}`
    + `&product=${e('b24-js-sdk')}`
    + `&type=${e(DEV_REQUEST_TYPE)}`
})

const frame = useTemplateRef<HTMLIFrameElement>('frame')

// Загрузчик формы Битрикс24 пишет метки посетителя (b24_crm_guest_*), поэтому форма — только после согласия
// на cookie аналитики, как на offer.bx-shef.by (bx-shef/lp, BriefForm.vue и shared/form-gate.ts). Баннер
// согласия (cookie-consent.js) подключает плагин Метрики; в сборке без Метрики баннера нет — форма сразу.
// 'wait' — баннер ещё грузится, 'ask' — согласия нет, 'load' — показываем форму.
const gate = ref<'wait' | 'ask' | 'load'>('wait')
const hasConsentBanner = /^\d+$/.test(String(config.public.yandexMetrikaId ?? '').trim())
let consentTimer: ReturnType<typeof setInterval> | undefined
// Окно согласия доступно (баннер мог не загрузиться, например из-за блокировщика) — иначе ссылки на него нет
const canOpenConsent = ref(false)

function openConsent() {
  window.BxConsent?.open()
}

function watchConsent() {
  if (!hasConsentBanner) {
    gate.value = 'load'
    return
  }
  // Скрипт баннера подключается асинхронно: ждём BxConsent до 5 с, потом — как без согласия
  let tries = 0
  const check = () => {
    const consent = window.BxConsent
    if (!consent && ++tries < 50) {
      return
    }
    clearInterval(consentTimer)
    consentTimer = undefined
    if (consent?.granted()) {
      gate.value = 'load'
      return
    }
    gate.value = 'ask'
    canOpenConsent.value = Boolean(consent)
    consent?.onAnalytics(() => {
      gate.value = 'load'
    })
  }
  consentTimer = setInterval(check, 100)
  check()
}

// Обёртка сообщает об отправке формы (события не пересекают границу iframe).
function onMessage(event: MessageEvent) {
  if (event.source !== frame.value?.contentWindow || event.origin !== window.location.origin) {
    return
  }
  if (event.data === 'b24:form:submit') {
    track(DEV_REQUEST_GOALS.submitted, { source: source.value })
  }
}

onMounted(() => {
  track(DEV_REQUEST_GOALS.opened, { source: source.value })
  window.addEventListener('message', onMessage)
  watchConsent()
})
onBeforeUnmount(() => {
  window.removeEventListener('message', onMessage)
  clearInterval(consentTimer)
})
</script>

<template>
  <B24Container class="py-10 sm:py-16 max-w-3xl">
    <h1 class="text-4xl sm:text-5xl font-bold mb-4 text-label">
      {{ title }}
    </h1>
    <p class="text-(length:--ui-font-size-xl) leading-(--ui-font-line-height-lg) text-description mb-2">
      Нужна интеграция с Битрикс24, доработка, приложение или помощь со SDK — опишите задачу, мы свяжемся с вами.
    </p>
    <p class="text-muted mb-8">
      Чем точнее описание, тем быстрее ответим: что должно получиться, какой у вас портал и в какие сроки это нужно.
    </p>

    <B24Card :b24ui="{ body: 'p-2 sm:p-4' }">
      <!-- [color-scheme:normal]: в тёмной теме сайта iframe получает схему dark, а документ формы — светлый;
           при несовпадении схем Chrome заливает фрейм белым, и под формой оставалась белая полоса -->
      <!-- Высоту задаёт min-height: обёртка высоту не сообщает. Форма №1 — около 780 px на телефоне и 660–710 px шире 640 px, плюс запас на подсказки ошибок -->
      <iframe
        v-if="gate === 'load'"
        ref="frame"
        :src="frameSrc"
        title="Форма заявки на разработку"
        loading="lazy"
        class="block w-full min-h-[840px] sm:min-h-[740px] border-0 rounded-(--ui-border-radius-md) [color-scheme:normal]"
      />
      <div v-else-if="gate === 'ask'" class="min-h-[240px] flex items-center justify-center px-4 py-8 text-center">
        <p class="text-description max-w-md">
          Форма заявки работает с cookie аналитики: загрузчик Битрикс24 ставит свои метки.
          <template v-if="canOpenConsent">
            Примите cookie
            <button
              type="button"
              class="inline underline underline-offset-4 text-primary hover:no-underline"
              @click="openConsent"
            >
              в окне согласия
            </button>
            — и форма появится. Или напишите на почту ниже.
          </template>
          <template v-else>
            Окно согласия не загрузилось (возможно, его скрыл блокировщик) — напишите на почту ниже.
          </template>
        </p>
      </div>
      <div v-else class="min-h-[240px]" aria-busy="true" />
    </B24Card>

    <p class="text-sm text-muted mt-4">
      Форма не загрузилась? Напишите на
      <a class="underline" href="mailto:offer@bx-shef.by?subject=Заявка%20на%20разработку%20(b24-js-sdk)">offer@bx-shef.by</a>.
    </p>
  </B24Container>
</template>
