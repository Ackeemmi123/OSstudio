/**
 * An invented physiotherapy clinic, for the clinic direction: treatments with their
 * length and price, opening hours at the desk, and booking kept at hand on a phone.
 * Everything here is made up, and the published page says so. The booking address is
 * on `.example`, a name kept for examples that leads nowhere.
 */
import type { Site } from "../../design-systems/services/content";
import { photo, w } from "./parts";

export const linden: Site = {
  design: { system: "services@0.1", direction: "clinic", palette: "teal", signature: "everyday" },
  content: {
    invented: true,
    language: "en",
    business: {
      name: "Linden Physiotherapy",
      legalName: "Linden Physiotherapy Oy",
      businessId: "0000000-5",
      address: "Fredrikinkatu 00, 00120 Helsinki",
      phone: "+358 40 000 0005",
      email: "hello@lindenphysio.example",
      hours: "Monday to Friday 8–19, Saturday 9–14",
      openingHours: [{ days: "Monday–Thursday", time: "8–19" }, { days: "Friday", time: "8–17" }, { days: "Saturday", time: "9–14" }, { days: "Sunday" }],
      booking: { href: "https://booking.lindenphysio.example/" },
    },
    assets: [
      photo("treatment", "1706353399656-210cca727a33", 5412, 3608, "Amir Rahimi guides a patient's arm as she lies on her side on the treatment table", true),
      photo("hands", "1668422550557-f096364b72b4", 3744, 5616, "A physiotherapist's hands pressing on a patient's lower back", false),
      photo("band", "1645005512942-a17817fb7c11", 5472, 3648, "A physiotherapist shows a patient how to hold a resistance band", false),
      photo("weights", "1645005513713-9e2b92a687d3", 5472, 3648, "A patient lifts two small weights while the physiotherapist steadies her wrists", false),
      photo("reformer", "1717500251688-1c369ec2ab44", 4672, 7008, "Kaisa Niemi adjusts a patient's position on a reformer in the exercise room", true),
      photo("waiting", "1776886099265-6366478b341b", 3000, 2001, "The waiting room: white chairs around a low round table, with plants on the shelves", false),
    ],
    promise: {
      whoFor: w("Physiotherapy in central Helsinki"),
      headline: w("The same physiotherapist at every visit."),
      why: w("For back, neck and shoulder pain, sports injuries and recovery after surgery. You leave the first visit with a clear plan, and exercises you can do at home."),
      action: { label: "Book a first visit", by: "booking" },
      reassurance: w("No referral needed. Cancel free of charge up to 24 hours before."),
      imageId: "treatment",
    },
    reasons: {
      items: [
        { title: w("One therapist"), text: w("You see the same person from the first visit to the last.") },
        { title: w("A written plan"), text: w("After the first visit you get your plan and exercises by email.") },
        { title: w("Unhurried visits"), text: w("A first visit is 60 minutes, so there is time to examine and to explain.") },
      ],
    },
    services: {
      label: "Treatments and prices",
      heading: w("What we treat, and what it costs."),
      items: [
        { name: w("First visit"), text: w("Examination, a first treatment and a plan. Bring earlier scans or statements if you have them."), price: w("€89"), duration: "60 min" },
        { name: w("Follow-up visit"), text: w("Treatment and a check on progress, with your exercises adjusted as you improve."), price: w("€72"), duration: "45 min" },
        { name: w("Sports physiotherapy"), text: w("For runners, skiers and team players: treatment of the injury and a staged return to training."), price: w("€89"), duration: "60 min" },
        { name: w("Recovery after surgery"), text: w("Rehabilitation after knee, hip or shoulder surgery, following your surgeon's instructions."), price: w("€72"), duration: "45 min" },
        { name: w("Exercise session"), text: w("Guided training in the exercise room, alone or in a group of up to four."), price: w("€45"), duration: "30 min" },
      ],
    },
    firstSteps: {
      label: "Your first visit",
      heading: w("What happens when you come in."),
      items: [
        { title: w("We listen"), text: w("You describe the problem, and what you want to get back to doing.") },
        { title: w("We examine"), text: w("Movement, strength, and what brings the pain on.") },
        { title: w("You get a plan"), text: w("What we will do, roughly how many visits, and what you do at home.") },
      ],
    },
    proof: { quotes: [], credentials: [w("Physiotherapists registered with Valvira"), w("Members of the Finnish Association of Physiotherapists"), w("Patient insurance in force")] },
    questions: {
      label: "Good to know",
      heading: w("Before you book."),
      items: [
        { question: w("Do I need a referral?"), answer: w("No. You can book directly. If you have a referral or scans, bring them with you.") },
        { question: w("How many visits will I need?"), answer: w("It depends on the problem. Most people come three to six times, and you hear our estimate at the first visit.") },
        { question: w("What should I wear?"), answer: w("Clothes you can move in. Shorts for knee and hip problems, a sleeveless top for shoulders.") },
        { question: w("Can I pay with a sports or wellbeing benefit?"), answer: w("Yes. We accept the common benefit cards, and you get a receipt for your insurer.") },
        { question: w("What if I need to cancel?"), answer: w("Cancel free of charge up to 24 hours before. Later cancellations are charged in full.") },
      ],
    },
    closing: { heading: w("Not sure what you need? Ask us."), text: w("Describe the problem in a few lines. A physiotherapist replies within one working day.") },
    signature: {
      everyday: {
        label: "A course of treatment",
        heading: w("Treatment here, exercises for home."),
        items: [
          { imageId: "hands", when: "First", text: w("Hands-on treatment where it hurts.") },
          { imageId: "band", when: "Then", text: w("An exercise we practise together until it feels right.") },
          { imageId: "weights", when: "At home", text: w("Two or three movements to keep doing, written down for you.") },
          { imageId: "reformer", when: "Later", text: w("Heavier training in the exercise room, when you are ready.") },
        ],
      },
    },
    about: {
      slug: "about",
      menuLabel: "About",
      label: "About the clinic",
      heading: w("A small clinic with long appointments."),
      lead: w("Linden Physiotherapy has treated backs, shoulders and knees on Fredrikinkatu since 2015."),
      story: [
        w("Sofia Lind opened the clinic after ten years on a hospital rehabilitation ward. She wanted visits long enough to find the cause, and the same therapist each time."),
        w("There are three of us now. We keep the diary loose enough that an acute back can usually be seen the same week."),
      ],
      imageId: "waiting",
      peopleLabel: "Your physiotherapists",
      people: [
        { name: "Sofia Lind", role: w("Physiotherapist, founder"), consent: "invented_test_data" },
        { name: "Amir Rahimi", role: w("Physiotherapist, sports injuries"), imageId: "treatment", consent: "invented_test_data" },
        { name: "Kaisa Niemi", role: w("Physiotherapist, recovery after surgery"), imageId: "reformer", consent: "invented_test_data" },
      ],
      seo: { title: "About | Linden Physiotherapy", description: "A small physiotherapy clinic in central Helsinki, with long appointments and the same therapist each time." },
    },
    contact: {
      slug: "contact",
      menuLabel: "Contact",
      heading: w("Book online, or ask first."),
      text: w("Booking online is quickest. If you are unsure which visit to choose, write to us and a physiotherapist replies within one working day."),
      detailsLabel: "Find us",
      seo: { title: "Contact | Linden Physiotherapy", description: "Book a first visit at Linden Physiotherapy on Fredrikinkatu in Helsinki, or ask a physiotherapist first." },
    },
    form: {
      nameLabel: "Your name",
      emailLabel: "Email",
      phoneLabel: "Phone, if you'd like a call",
      messageLabel: "What is the problem, and how long have you had it?",
      send: "Send message",
      whatHappensNext: w("A physiotherapist replies within one working day."),
      consent: w("We use your details only to answer your message. Please leave out anything you would not want in an email. Test wording, not legally reviewed."),
    },
    privacy: {
      slug: "privacy",
      menuLabel: "Privacy",
      heading: "How we handle your details",
      paragraphs: [w("This is a test site for an invented business. It is not a real privacy notice, and a real one needs legal review before any site goes live."), w("Please don't enter real personal details in its forms.")],
      seo: { title: "Privacy | Linden Physiotherapy", description: "A placeholder privacy page on a test site for an invented business." },
    },
    notFound: { heading: "That page isn't here.", text: "The address may have changed. Treatments, prices and opening hours are on the front page.", back: "Go to the front page" },
    menu: { servicesLabel: "Treatments", questionsLabel: "Questions" },
    home: { seo: { title: "Linden Physiotherapy | Physiotherapy in central Helsinki", description: "Physiotherapy for back, neck and shoulder pain, sports injuries and recovery after surgery. The same physiotherapist at every visit." } },
  },
};
